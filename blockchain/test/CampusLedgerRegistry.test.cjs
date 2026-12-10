const { expect } = require('chai');
const { ethers } = require('hardhat');

const ITEM_TYPE = {
  Lost: 0,
  Found: 1,
};

const ITEM_STATUS = {
  Registered: 0,
  ClaimApproved: 1,
  HandedOver: 2,
  Closed: 3,
};

async function expectRevert(txPromise, expectedReason) {
  try {
    await txPromise;
    expect.fail(`Expected transaction to revert with "${expectedReason}"`);
  } catch (error) {
    const message = error?.shortMessage || error?.message || '';
    expect(message).to.include(expectedReason);
  }
}

describe('CampusLedgerRegistry Smart Contract', function () {
  let registry;
  let superAdmin;
  let registrar2;
  let ordinaryUser;
  let thirdParty;

  const sampleItemCode = 'LL-2026-0001';
  const sampleRecordHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-v1","LL-2026-0001","FOUND","Casio Calculator"]')
  );
  const tamperedRecordHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-v1","LL-2026-0001","FOUND","Modified Title"]')
  );
  const sampleRejectHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-claim-v1","LL-2026-0001","1","REJECTED","salt1"]')
  );
  const sampleApproveHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-claim-v1","LL-2026-0001","2","APPROVED","salt2"]')
  );
  const sampleHandoverHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-handover-v1","LL-2026-0001","2","salt3"]')
  );
  const sampleCloseHash = ethers.sha256(
    ethers.toUtf8Bytes('["campus-ledger-close-v1","LL-2026-0002","EXPIRED","salt4"]')
  );

  beforeEach(async function () {
    [superAdmin, registrar2, ordinaryUser, thirdParty] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory('CampusLedgerRegistry');
    registry = await Factory.deploy();
    await registry.waitForDeployment();
  });

  describe('Deployment & Registrar Access Control', function () {
    it('sets deployer as superAdmin and initial authorized registrar', async function () {
      expect(await registry.superAdmin()).to.equal(superAdmin.address);
      expect(await registry.isAuthorizedRegistrar(superAdmin.address)).to.equal(true);
      expect(await registry.isAuthorizedRegistrar(ordinaryUser.address)).to.equal(false);
      expect(await registry.registrarCount()).to.equal(1n);
    });

    it('allows superAdmin to authorize and revoke another registrar wallet', async function () {
      const authTx = await registry.authorizeRegistrar(registrar2.address);
      const authReceipt = await authTx.wait();
      expect(authReceipt.status).to.equal(1);
      expect(await registry.isAuthorizedRegistrar(registrar2.address)).to.equal(true);
      expect(await registry.registrarCount()).to.equal(2n);

      // Authorized registrar can register an item
      await registry
        .connect(registrar2)
        .registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash);
      expect(await registry.itemExists(sampleItemCode)).to.equal(true);

      // Revoke registrar2
      await registry.revokeRegistrar(registrar2.address);
      expect(await registry.isAuthorizedRegistrar(registrar2.address)).to.equal(false);
      expect(await registry.registrarCount()).to.equal(1n);

      // Revoked registrar can no longer write
      await expectRevert(
        registry
          .connect(registrar2)
          .registerItem('LL-2026-0002', ITEM_TYPE.Lost, sampleRecordHash),
        'Caller is not an authorized registrar'
      );
    });

    it('blocks non-superAdmin from authorizing or revoking registrars', async function () {
      await expectRevert(
        registry.connect(ordinaryUser).authorizeRegistrar(registrar2.address),
        'Only superAdmin can perform this action'
      );

      await registry.authorizeRegistrar(registrar2.address);

      await expectRevert(
        registry.connect(registrar2).revokeRegistrar(superAdmin.address),
        'Only superAdmin can perform this action'
      );
    });

    it('prevents revoking superAdmin directly and rejects zero addresses', async function () {
      await expectRevert(
        registry.authorizeRegistrar(ethers.ZeroAddress),
        'Invalid zero address'
      );
      await expectRevert(
        registry.revokeRegistrar(superAdmin.address),
        'Cannot revoke superAdmin registrar role'
      );
    });

    it('supports transferring superAdmin and automatically authorizes new superAdmin', async function () {
      await registry.transferSuperAdmin(registrar2.address);
      expect(await registry.superAdmin()).to.equal(registrar2.address);
      expect(await registry.isAuthorizedRegistrar(registrar2.address)).to.equal(true);

      // Previous superAdmin can now be revoked by the new superAdmin
      await registry.connect(registrar2).revokeRegistrar(superAdmin.address);
      expect(await registry.isAuthorizedRegistrar(superAdmin.address)).to.equal(false);
    });
  });

  describe('Item Registration & Duplicate Prevention', function () {
    it('registers a valid item, emits ItemRegistered, and stores history', async function () {
      const tx = await registry.registerItem(
        sampleItemCode,
        ITEM_TYPE.Found,
        sampleRecordHash
      );
      const receipt = await tx.wait();

      const parsedEvents = receipt.logs
        .map((log) => {
          try {
            return registry.interface.parseLog(log);
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      const regEvent = parsedEvents.find((e) => e.name === 'ItemRegistered');
      expect(regEvent).to.not.equal(undefined);
      expect(regEvent.args.itemCode).to.equal(sampleItemCode);
      expect(regEvent.args.recordHash).to.equal(sampleRecordHash);
      expect(regEvent.args.registrar).to.equal(superAdmin.address);

      const record = await registry.getItem(sampleItemCode);
      expect(record.itemCode).to.equal(sampleItemCode);
      expect(Number(record.itemType)).to.equal(ITEM_TYPE.Found);
      expect(Number(record.status)).to.equal(ITEM_STATUS.Registered);
      expect(record.recordHash).to.equal(sampleRecordHash);
      expect(record.registeredBy).to.equal(superAdmin.address);
      expect(record.exists).to.equal(true);
      expect(await registry.totalRegisteredItems()).to.equal(1n);

      const history = await registry.getItemHistory(sampleItemCode);
      expect(history.length).to.equal(1);
      expect(history[0].action).to.equal('REGISTERED');
    });

    it('prevents ordinary users from registering items', async function () {
      await expectRevert(
        registry
          .connect(ordinaryUser)
          .registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash),
        'Caller is not an authorized registrar'
      );
    });

    it('prevents duplicate item code registration and invalid inputs', async function () {
      await registry.registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash);

      await expectRevert(
        registry.registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash),
        'Item code is already registered'
      );

      await expectRevert(
        registry.registerItem('', ITEM_TYPE.Lost, sampleRecordHash),
        'Item code is required'
      );

      await expectRevert(
        registry.registerItem('LL-2026-0009', ITEM_TYPE.Lost, ethers.ZeroHash),
        'Record hash is required'
      );
    });
  });

  describe('Claim Resolution, Handover & Valid Status Transitions', function () {
    beforeEach(async function () {
      await registry.registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash);
    });

    it('runs complete lifecycle: Registered -> ClaimRejected -> ClaimApproved -> HandedOver', async function () {
      // 1. Formal claim rejection keeps status Registered
      await registry.recordClaimRejection(sampleItemCode, sampleRejectHash);
      let item = await registry.getItem(sampleItemCode);
      expect(Number(item.status)).to.equal(ITEM_STATUS.Registered);
      expect(item.latestDecisionHash).to.equal(sampleRejectHash);

      // 2. Claim approval moves status to ClaimApproved
      await registry.approveClaim(sampleItemCode, sampleApproveHash);
      item = await registry.getItem(sampleItemCode);
      expect(Number(item.status)).to.equal(ITEM_STATUS.ClaimApproved);
      expect(item.latestDecisionHash).to.equal(sampleApproveHash);

      // 3. Handover confirmation moves status to HandedOver (terminal)
      await registry.confirmHandover(sampleItemCode, sampleHandoverHash);
      item = await registry.getItem(sampleItemCode);
      expect(Number(item.status)).to.equal(ITEM_STATUS.HandedOver);
      expect(item.handoverHash).to.equal(sampleHandoverHash);
      expect(item.handedOverAt > 0n).to.equal(true);

      // Full audit history has 4 entries in chronological order
      const history = await registry.getItemHistory(sampleItemCode);
      expect(history.map((h) => h.action)).to.deep.equal([
        'REGISTERED',
        'CLAIM_REJECTED',
        'CLAIM_APPROVED',
        'HANDED_OVER',
      ]);
    });

    it('blocks unauthorized wallets from claim approval, rejection, handover, and closing', async function () {
      await expectRevert(
        registry.connect(ordinaryUser).approveClaim(sampleItemCode, sampleApproveHash),
        'Caller is not an authorized registrar'
      );
      await expectRevert(
        registry
          .connect(ordinaryUser)
          .recordClaimRejection(sampleItemCode, sampleRejectHash),
        'Caller is not an authorized registrar'
      );
      await expectRevert(
        registry.connect(ordinaryUser).confirmHandover(sampleItemCode, sampleHandoverHash),
        'Caller is not an authorized registrar'
      );
      await expectRevert(
        registry.connect(ordinaryUser).closeItem(sampleItemCode, sampleCloseHash),
        'Caller is not an authorized registrar'
      );
    });

    it('blocks invalid status transitions across every lifecycle boundary', async function () {
      // Cannot confirm handover directly from Registered
      await expectRevert(
        registry.confirmHandover(sampleItemCode, sampleHandoverHash),
        'Handover requires an approved claim first'
      );

      // Approve claim
      await registry.approveClaim(sampleItemCode, sampleApproveHash);

      // Cannot approve a second claim once ClaimApproved
      await expectRevert(
        registry.approveClaim(sampleItemCode, sampleApproveHash),
        'Claim can only be approved for a Registered item'
      );

      // Cannot log claim rejection after ClaimApproved
      await expectRevert(
        registry.recordClaimRejection(sampleItemCode, sampleRejectHash),
        'Claim rejection can only be recorded for a Registered item'
      );

      // Confirm handover -> terminal
      await registry.confirmHandover(sampleItemCode, sampleHandoverHash);

      // Cannot re-handover or close once HandedOver
      await expectRevert(
        registry.confirmHandover(sampleItemCode, sampleHandoverHash),
        'Handover requires an approved claim first'
      );
      await expectRevert(
        registry.closeItem(sampleItemCode, sampleCloseHash),
        'Item is already in a terminal status'
      );
    });

    it('allows closing a Registered item and locks further transitions', async function () {
      await registry.closeItem(sampleItemCode, sampleCloseHash);
      const item = await registry.getItem(sampleItemCode);
      expect(Number(item.status)).to.equal(ITEM_STATUS.Closed);

      await expectRevert(
        registry.approveClaim(sampleItemCode, sampleApproveHash),
        'Claim can only be approved for a Registered item'
      );
      await expectRevert(
        registry.closeItem(sampleItemCode, sampleCloseHash),
        'Item is already in a terminal status'
      );
    });
  });

  describe('Public Read-Only Verification', function () {
    it('allows any public caller to verify matching vs tampered record hashes', async function () {
      await registry.registerItem(sampleItemCode, ITEM_TYPE.Found, sampleRecordHash);

      // Ordinary caller verifies valid hash without registrar permissions
      const validResult = await registry
        .connect(thirdParty)
        .verifyItemHash(sampleItemCode, sampleRecordHash);
      expect(validResult.exists).to.equal(true);
      expect(validResult.hashMatches).to.equal(true);
      expect(Number(validResult.currentStatus)).to.equal(ITEM_STATUS.Registered);

      // Tampered off-chain data produces a hash mismatch
      const tamperedResult = await registry
        .connect(thirdParty)
        .verifyItemHash(sampleItemCode, tamperedRecordHash);
      expect(tamperedResult.exists).to.equal(true);
      expect(tamperedResult.hashMatches).to.equal(false);

      // Unknown item code returns exists = false cleanly
      const unknownResult = await registry
        .connect(thirdParty)
        .verifyItemHash('LL-2026-9999', sampleRecordHash);
      expect(unknownResult.exists).to.equal(false);
      expect(unknownResult.hashMatches).to.equal(false);
    });
  });
});
