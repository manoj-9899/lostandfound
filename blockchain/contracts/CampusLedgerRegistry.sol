// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title CampusLedgerRegistry
 * @notice Tamper-evident single-campus Lost & Found registry.
 *
 * Privacy & Access Rules:
 * - Only authorized campus registrar (admin) wallets may write to this contract.
 * - Students and faculty never send blockchain transactions.
 * - Personal information (names, emails, campus IDs, phone numbers) and private
 *   ownership claim evidence are NEVER stored on-chain. Only neutral item codes,
 *   privacy-safe SHA-256 fingerprints (bytes32), statuses, and timestamps are recorded.
 *
 * Backend-to-Blockchain Status Mapping:
 * - SQLite PENDING_REVIEW / REJECTED_REPORT -> Off-chain only (never registered)
 * - SQLite ACTIVE / CLAIM_UNDER_REVIEW      -> ItemStatus.Registered (0)
 * - SQLite CLAIM_APPROVED                   -> ItemStatus.ClaimApproved (1)
 * - SQLite HANDED_OVER                      -> ItemStatus.HandedOver (2, terminal)
 * - SQLite CLOSED                           -> ItemStatus.Closed (3, terminal)
 */
contract CampusLedgerRegistry {
    enum ItemType {
        Lost,
        Found
    }

    enum ItemStatus {
        Registered,
        ClaimApproved,
        HandedOver,
        Closed
    }

    struct ItemRecord {
        string itemCode;
        ItemType itemType;
        ItemStatus status;
        bytes32 recordHash;
        bytes32 latestDecisionHash;
        bytes32 handoverHash;
        address registeredBy;
        address lastUpdatedBy;
        uint256 registeredAt;
        uint256 updatedAt;
        uint256 handedOverAt;
        bool exists;
    }

    struct HistoryEntry {
        string action;
        ItemStatus resultingStatus;
        bytes32 payloadHash;
        address actor;
        uint256 timestamp;
    }

    address public superAdmin;
    uint256 public registrarCount;
    uint256 public totalRegisteredItems;

    mapping(address => bool) private registrars;
    mapping(bytes32 => ItemRecord) private items;
    mapping(bytes32 => HistoryEntry[]) private itemHistory;

    event RegistrarAuthorized(
        address indexed wallet,
        address indexed authorizedBy,
        uint256 timestamp
    );
    event RegistrarRevoked(
        address indexed wallet,
        address indexed revokedBy,
        uint256 timestamp
    );
    event SuperAdminTransferred(
        address indexed previousAdmin,
        address indexed newAdmin,
        uint256 timestamp
    );

    event ItemRegistered(
        bytes32 indexed itemKey,
        string itemCode,
        ItemType itemType,
        bytes32 recordHash,
        address indexed registrar,
        uint256 timestamp
    );
    event ClaimApproved(
        bytes32 indexed itemKey,
        string itemCode,
        bytes32 decisionHash,
        address indexed registrar,
        uint256 timestamp
    );
    event ClaimRejected(
        bytes32 indexed itemKey,
        string itemCode,
        bytes32 decisionHash,
        address indexed registrar,
        uint256 timestamp
    );
    event ItemHandedOver(
        bytes32 indexed itemKey,
        string itemCode,
        bytes32 handoverHash,
        address indexed registrar,
        uint256 timestamp
    );
    event ItemClosed(
        bytes32 indexed itemKey,
        string itemCode,
        bytes32 reasonHash,
        address indexed registrar,
        uint256 timestamp
    );

    modifier onlySuperAdmin() {
        require(msg.sender == superAdmin, "Only superAdmin can perform this action");
        _;
    }

    modifier onlyRegistrar() {
        require(registrars[msg.sender], "Caller is not an authorized registrar");
        _;
    }

    constructor() {
        superAdmin = msg.sender;
        registrars[msg.sender] = true;
        registrarCount = 1;
        emit RegistrarAuthorized(msg.sender, msg.sender, block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Registrar Access Control
    // -------------------------------------------------------------------------

    function authorizeRegistrar(address wallet) external onlySuperAdmin {
        require(wallet != address(0), "Invalid zero address");
        require(!registrars[wallet], "Wallet is already an authorized registrar");

        registrars[wallet] = true;
        registrarCount += 1;
        emit RegistrarAuthorized(wallet, msg.sender, block.timestamp);
    }

    function revokeRegistrar(address wallet) external onlySuperAdmin {
        require(wallet != address(0), "Invalid zero address");
        require(wallet != superAdmin, "Cannot revoke superAdmin registrar role");
        require(registrars[wallet], "Wallet is not an authorized registrar");

        registrars[wallet] = false;
        registrarCount -= 1;
        emit RegistrarRevoked(wallet, msg.sender, block.timestamp);
    }

    function transferSuperAdmin(address newSuperAdmin) external onlySuperAdmin {
        require(newSuperAdmin != address(0), "Invalid zero address");
        require(newSuperAdmin != superAdmin, "Address is already superAdmin");

        address previousAdmin = superAdmin;
        superAdmin = newSuperAdmin;

        if (!registrars[newSuperAdmin]) {
            registrars[newSuperAdmin] = true;
            registrarCount += 1;
            emit RegistrarAuthorized(newSuperAdmin, msg.sender, block.timestamp);
        }

        emit SuperAdminTransferred(previousAdmin, newSuperAdmin, block.timestamp);
    }

    function isAuthorizedRegistrar(address wallet) external view returns (bool) {
        return registrars[wallet];
    }

    // -------------------------------------------------------------------------
    // Item Lifecycle Write Operations (Authorized Registrars Only)
    // -------------------------------------------------------------------------

    function _itemKey(string calldata itemCode) internal pure returns (bytes32) {
        require(bytes(itemCode).length > 0, "Item code is required");
        require(bytes(itemCode).length <= 40, "Item code is too long");
        return keccak256(abi.encodePacked(itemCode));
    }

    /**
     * @notice Registers a campus-verified item on-chain (SQLite ACTIVE -> Registered).
     */
    function registerItem(
        string calldata itemCode,
        ItemType itemType,
        bytes32 recordHash
    ) external onlyRegistrar {
        require(recordHash != bytes32(0), "Record hash is required");

        bytes32 key = _itemKey(itemCode);
        require(!items[key].exists, "Item code is already registered");

        items[key] = ItemRecord({
            itemCode: itemCode,
            itemType: itemType,
            status: ItemStatus.Registered,
            recordHash: recordHash,
            latestDecisionHash: bytes32(0),
            handoverHash: bytes32(0),
            registeredBy: msg.sender,
            lastUpdatedBy: msg.sender,
            registeredAt: block.timestamp,
            updatedAt: block.timestamp,
            handedOverAt: 0,
            exists: true
        });

        itemHistory[key].push(
            HistoryEntry({
                action: "REGISTERED",
                resultingStatus: ItemStatus.Registered,
                payloadHash: recordHash,
                actor: msg.sender,
                timestamp: block.timestamp
            })
        );

        totalRegisteredItems += 1;

        emit ItemRegistered(
            key,
            itemCode,
            itemType,
            recordHash,
            msg.sender,
            block.timestamp
        );
    }

    /**
     * @notice Records formal approval of a verified ownership claim (Registered -> ClaimApproved).
     * @param decisionHash Salted SHA-256 commitment of neutral decision metadata (zero PII).
     */
    function approveClaim(
        string calldata itemCode,
        bytes32 decisionHash
    ) external onlyRegistrar {
        require(decisionHash != bytes32(0), "Decision hash is required");

        bytes32 key = _itemKey(itemCode);
        ItemRecord storage record = items[key];
        require(record.exists, "Item is not registered");
        require(
            record.status == ItemStatus.Registered,
            "Claim can only be approved for a Registered item"
        );

        record.status = ItemStatus.ClaimApproved;
        record.latestDecisionHash = decisionHash;
        record.lastUpdatedBy = msg.sender;
        record.updatedAt = block.timestamp;

        itemHistory[key].push(
            HistoryEntry({
                action: "CLAIM_APPROVED",
                resultingStatus: ItemStatus.ClaimApproved,
                payloadHash: decisionHash,
                actor: msg.sender,
                timestamp: block.timestamp
            })
        );

        emit ClaimApproved(key, itemCode, decisionHash, msg.sender, block.timestamp);
    }

    /**
     * @notice Logs a formal claim rejection while keeping the item Registered so rightful owners can still claim.
     * @param decisionHash Salted SHA-256 commitment of neutral decision metadata (zero PII).
     */
    function recordClaimRejection(
        string calldata itemCode,
        bytes32 decisionHash
    ) external onlyRegistrar {
        require(decisionHash != bytes32(0), "Decision hash is required");

        bytes32 key = _itemKey(itemCode);
        ItemRecord storage record = items[key];
        require(record.exists, "Item is not registered");
        require(
            record.status == ItemStatus.Registered,
            "Claim rejection can only be recorded for a Registered item"
        );

        record.latestDecisionHash = decisionHash;
        record.lastUpdatedBy = msg.sender;
        record.updatedAt = block.timestamp;

        itemHistory[key].push(
            HistoryEntry({
                action: "CLAIM_REJECTED",
                resultingStatus: ItemStatus.Registered,
                payloadHash: decisionHash,
                actor: msg.sender,
                timestamp: block.timestamp
            })
        );

        emit ClaimRejected(key, itemCode, decisionHash, msg.sender, block.timestamp);
    }

    /**
     * @notice Confirms physical desk return and permanently locks the item (ClaimApproved -> HandedOver).
     * @param handoverHash Salted SHA-256 commitment of desk handover verification metadata.
     */
    function confirmHandover(
        string calldata itemCode,
        bytes32 handoverHash
    ) external onlyRegistrar {
        require(handoverHash != bytes32(0), "Handover hash is required");

        bytes32 key = _itemKey(itemCode);
        ItemRecord storage record = items[key];
        require(record.exists, "Item is not registered");
        require(
            record.status == ItemStatus.ClaimApproved,
            "Handover requires an approved claim first"
        );

        record.status = ItemStatus.HandedOver;
        record.handoverHash = handoverHash;
        record.lastUpdatedBy = msg.sender;
        record.updatedAt = block.timestamp;
        record.handedOverAt = block.timestamp;

        itemHistory[key].push(
            HistoryEntry({
                action: "HANDED_OVER",
                resultingStatus: ItemStatus.HandedOver,
                payloadHash: handoverHash,
                actor: msg.sender,
                timestamp: block.timestamp
            })
        );

        emit ItemHandedOver(key, itemCode, handoverHash, msg.sender, block.timestamp);
    }

    /**
     * @notice Permanently closes an expired or withdrawn item (Registered or ClaimApproved -> Closed).
     */
    function closeItem(
        string calldata itemCode,
        bytes32 reasonHash
    ) external onlyRegistrar {
        require(reasonHash != bytes32(0), "Reason hash is required");

        bytes32 key = _itemKey(itemCode);
        ItemRecord storage record = items[key];
        require(record.exists, "Item is not registered");
        require(
            record.status == ItemStatus.Registered ||
                record.status == ItemStatus.ClaimApproved,
            "Item is already in a terminal status"
        );

        record.status = ItemStatus.Closed;
        record.latestDecisionHash = reasonHash;
        record.lastUpdatedBy = msg.sender;
        record.updatedAt = block.timestamp;

        itemHistory[key].push(
            HistoryEntry({
                action: "CLOSED",
                resultingStatus: ItemStatus.Closed,
                payloadHash: reasonHash,
                actor: msg.sender,
                timestamp: block.timestamp
            })
        );

        emit ItemClosed(key, itemCode, reasonHash, msg.sender, block.timestamp);
    }

    // -------------------------------------------------------------------------
    // Public Read-Only Verification Functions (No Gas / No MetaMask Required)
    // -------------------------------------------------------------------------

    function itemExists(string calldata itemCode) external view returns (bool) {
        if (bytes(itemCode).length == 0 || bytes(itemCode).length > 40) {
            return false;
        }
        return items[keccak256(abi.encodePacked(itemCode))].exists;
    }

    function getItem(
        string calldata itemCode
    ) external view returns (ItemRecord memory) {
        bytes32 key = _itemKey(itemCode);
        require(items[key].exists, "Item is not registered");
        return items[key];
    }

    function getItemHistory(
        string calldata itemCode
    ) external view returns (HistoryEntry[] memory) {
        bytes32 key = _itemKey(itemCode);
        require(items[key].exists, "Item is not registered");
        return itemHistory[key];
    }

    function verifyItemHash(
        string calldata itemCode,
        bytes32 expectedRecordHash
    )
        external
        view
        returns (
            bool exists,
            bool hashMatches,
            ItemStatus currentStatus,
            uint256 registeredAt,
            uint256 updatedAt
        )
    {
        if (bytes(itemCode).length == 0 || bytes(itemCode).length > 40) {
            return (false, false, ItemStatus.Registered, 0, 0);
        }

        ItemRecord storage record = items[keccak256(abi.encodePacked(itemCode))];
        if (!record.exists) {
            return (false, false, ItemStatus.Registered, 0, 0);
        }

        return (
            true,
            record.recordHash == expectedRecordHash,
            record.status,
            record.registeredAt,
            record.updatedAt
        );
    }
}
