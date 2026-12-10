const fs = require('node:fs');
const path = require('node:path');
const hre = require('hardhat');

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log(`Deploying CampusLedgerRegistry with registrar account: ${deployer.address}`);

  const RegistryFactory = await hre.ethers.getContractFactory('CampusLedgerRegistry');
  const registry = await RegistryFactory.deploy();
  await registry.waitForDeployment();

  const contractAddress = await registry.getAddress();
  const artifact = await hre.artifacts.readArtifact('CampusLedgerRegistry');

  // Optional: authorize an additional campus registrar wallet from env
  const extraRegistrar = (process.env.EXTRA_REGISTRAR_ADDRESS || '').trim();
  if (extraRegistrar && hre.ethers.isAddress(extraRegistrar)) {
    const tx = await registry.authorizeRegistrar(extraRegistrar);
    await tx.wait();
    console.log(`Authorized extra registrar wallet: ${extraRegistrar}`);
  }

  const deploymentsDir = path.resolve(__dirname, '../deployments');
  fs.mkdirSync(deploymentsDir, { recursive: true });

  const deploymentInfo = {
    contractName: 'CampusLedgerRegistry',
    address: contractAddress,
    chainId: Number(network.chainId),
    networkName: hre.network.name,
    superAdmin: deployer.address,
    deployedAt: new Date().toISOString(),
    abi: artifact.abi,
  };

  const outputPath = path.join(deploymentsDir, `${hre.network.name}.json`);
  fs.writeFileSync(outputPath, JSON.stringify(deploymentInfo, null, 2));

  console.log(`CampusLedgerRegistry deployed at: ${contractAddress}`);
  console.log(`Chain ID: ${deploymentInfo.chainId}`);
  console.log(`Deployment artifact written to: ${outputPath}`);
}

main().catch((err) => {
  console.error('Deployment failed:', err);
  process.exitCode = 1;
});
