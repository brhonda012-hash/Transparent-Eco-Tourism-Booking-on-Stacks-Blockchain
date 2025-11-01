// tests/ConservationFund.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { Cl, ClarityValue, uintCV, stringUtf8CV, buffCV, principalCV, someCV, noneCV, listCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_PROJECT_NOT_FOUND = 101;
const ERR_PROJECT_INACTIVE = 102;
const ERR_INVALID_AMOUNT = 103;
const ERR_INSUFFICIENT_BALANCE = 104;
const ERR_PROJECT_ALREADY_VERIFIED = 105;
const ERR_PROJECT_NOT_VERIFIED = 106;
const ERR_MAX_PROJECTS_EXCEEDED = 118;

interface Project {
  name: string;
  description: string;
  wallet: string;
  verified: boolean;
  active: boolean;
  createdAt: bigint;
  creator: string;
  targetAmount: bigint;
  receivedAmount: bigint;
  impactMetrics: string[];
  region: string;
  category: string;
  lockedUntil: bigint;
}

interface FundFlow {
  amount: bigint;
  fee: bigint;
  timestamp: bigint;
  sender: string;
}

class ConservationFundMock {
  state = {
    contractOwner: "ST1OWNER",
    nextProjectId: 0,
    maxProjects: 500,
    platformFeeRate: 5,
    lockPeriodBlocks: 1440,
    oraclePrincipal: "ST1ORACLE",
    totalFundsRouted: 0n,
    totalImpactRewards: 0n,
    projects: new Map<number, Project>(),
    projectWallets: new Map<string, number>(),
    projectImpacts: new Map<string, { reported: boolean; verified: boolean; reward: bigint; timestamp: bigint }>(),
    fundFlows: new Map<string, FundFlow>(),
    lockedFunds: new Map<string, bigint>(),
  };

  blockHeight = 1000n;
  caller = "ST1CALLER";
  contract = "ST1CONTRACT";
  balances = new Map<string, bigint>([
    ["ST1CALLER", 1000000n],
    ["ST1CONTRACT", 0n],
  ]);

  reset() {
    this.state = {
      contractOwner: "ST1OWNER",
      nextProjectId: 0,
      maxProjects: 500,
      platformFeeRate: 5,
      lockPeriodBlocks: 1440,
      oraclePrincipal: "ST1ORACLE",
      totalFundsRouted: 0n,
      totalImpactRewards: 0n,
      projects: new Map(),
      projectWallets: new Map(),
      projectImpacts: new Map(),
      fundFlows: new Map(),
      lockedFunds: new Map(),
    };
    this.blockHeight = 1000n;
    this.caller = "ST1CALLER";
    this.balances = new Map([
      ["ST1CALLER", 1000000n],
      ["ST1CONTRACT", 0n],
    ]);
  }

  private getBalance(principal: string): bigint {
    return this.balances.get(principal) || 0n;
  }

  private transfer(from: string, to: string, amount: bigint): boolean {
    const fromBal = this.getBalance(from);
    if (fromBal < amount) return false;
    this.balances.set(from, fromBal - amount);
    this.balances.set(to, this.getBalance(to) + amount);
    return true;
  }

  createProject(
    name: string,
    description: string,
    wallet: string,
    targetAmount: bigint,
    impactMetrics: string[],
    region: string,
    category: string
  ): { ok: boolean; value: number | number } {
    if (this.state.nextProjectId >= this.state.maxProjects) return { ok: false, value: ERR_MAX_PROJECTS_EXCEEDED };
    if (!name || name.length === 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (wallet === this.caller) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (this.state.projectWallets.has(wallet)) return { ok: false, value: ERR_PROJECT_ALREADY_VERIFIED };

    const id = this.state.nextProjectId;
    this.state.projects.set(id, {
      name,
      description,
      wallet,
      verified: false,
      active: true,
      createdAt: this.blockHeight,
      creator: this.caller,
      targetAmount,
      receivedAmount: 0n,
      impactMetrics,
      region,
      category,
      lockedUntil: 0n,
    });
    this.state.projectWallets.set(wallet, id);
    this.state.nextProjectId++;
    return { ok: true, value: id };
  }

  verifyProject(projectId: number): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const project = this.state.projects.get(projectId);
    if (!project) return { ok: false, value: ERR_PROJECT_NOT_FOUND };
    if (project.verified) return { ok: false, value: ERR_PROJECT_ALREADY_VERIFIED };
    project.verified = true;
    return { ok: true, value: true };
  }

  routeFunds(projectId: number, amount: bigint, txHash: Uint8Array): { ok: boolean; value: { net: bigint; fee: bigint } | number } {
    const project = this.state.projects.get(projectId);
    if (!project) return { ok: false, value: ERR_PROJECT_NOT_FOUND };
    if (!project.verified) return { ok: false, value: ERR_PROJECT_NOT_VERIFIED };
    if (!project.active) return { ok: false, value: ERR_PROJECT_INACTIVE };
    if (this.getBalance(this.caller) < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };

    const fee = (amount * BigInt(this.state.platformFeeRate)) / 10000n;
    const net = amount - fee;

    if (!this.transfer(this.caller, project.wallet, net)) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };

    project.receivedAmount += net;
    this.state.totalFundsRouted += net;

    const key = `${Buffer.from(txHash).toString("hex")}-${projectId}`;
    this.state.fundFlows.set(key, {
      amount,
      fee,
      timestamp: this.blockHeight,
      sender: this.caller,
    });

    return { ok: true, value: { net, fee } };
  }

  setPlatformFee(rate: number): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (rate > 1000) return { ok: false, value: ERR_INVALID_AMOUNT };
    this.state.platformFeeRate = rate;
    return { ok: true, value: true };
  }
}

describe("ConservationFund", () => {
  let mock: ConservationFundMock;

  beforeEach(() => {
    mock = new ConservationFundMock();
    mock.reset();
  });

  it("creates project successfully", () => {
    const result = mock.createProject(
      "Rainforest Restoration",
      "Protecting Amazon biodiversity",
      "ST2WALLET",
      1000000n,
      ["Trees planted", "CO2 sequestered"],
      "Amazonas",
      "Reforestation"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const project = mock.state.projects.get(0);
    expect(project?.name).toBe("Rainforest Restoration");
    expect(project?.wallet).toBe("ST2WALLET");
    expect(project?.verified).toBe(false);
  });

  it("rejects duplicate wallet", () => {
    mock.createProject("A", "B", "ST2WALLET", 100n, [], "R", "C");
    const result = mock.createProject("B", "C", "ST2WALLET", 200n, [], "R", "C");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PROJECT_ALREADY_VERIFIED);
  });

  it("verifies project as owner", () => {
    mock.createProject("P", "D", "ST2WALLET", 100n, [], "R", "C");
    mock.caller = "ST1OWNER";
    const result = mock.verifyProject(0);
    expect(result.ok).toBe(true);
    expect(mock.state.projects.get(0)?.verified).toBe(true);
  });

  it("routes funds with correct fee split", () => {
    mock.createProject("P", "D", "ST2WALLET", 1000000n, [], "R", "C");
    mock.caller = "ST1OWNER";
    mock.verifyProject(0);
    mock.caller = "ST1CALLER";

    const txHash = new Uint8Array(32).fill(1);
    const result = mock.routeFunds(0, 10000n, txHash);

    expect(result.ok).toBe(true);
    const value = result.value as { net: bigint; fee: bigint };
    expect(value.net).toBe(9995n);
    expect(value.fee).toBe(5n);
    expect(mock.state.projects.get(0)?.receivedAmount).toBe(9995n);
  });

  it("applies platform fee correctly at 1%", () => {
    mock.createProject("P", "D", "ST2WALLET", 100n, [], "R", "C");
    mock.caller = "ST1OWNER";
    mock.verifyProject(0);
    mock.setPlatformFee(100);
    mock.caller = "ST1CALLER";

    const result = mock.routeFunds(0, 10000n, new Uint8Array(32));
    const value = result.value as { net: bigint; fee: bigint };
    expect(value.fee).toBe(100n);
    expect(value.net).toBe(9900n);
  });

  it("rejects routing to unverified project", () => {
    mock.createProject("P", "D", "ST2WALLET", 100n, [], "R", "C");
    const result = mock.routeFunds(0, 1000n, new Uint8Array(32));
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PROJECT_NOT_VERIFIED);
  });

  it("tracks total funds routed", () => {
    mock.createProject("A", "B", "ST2A", 100n, [], "R", "C");
    mock.createProject("B", "C", "ST2B", 200n, [], "R", "C");
    mock.caller = "ST1OWNER";
    mock.verifyProject(0);
    mock.verifyProject(1);
    mock.caller = "ST1CALLER";

    mock.routeFunds(0, 10000n, new Uint8Array(32));
    mock.routeFunds(1, 20000n, new Uint8Array(32).fill(2));

    expect(mock.state.totalFundsRouted).toBe(29985n);
  });

  it("prevents max projects overflow", () => {
    mock.state.nextProjectId = 500;
    const result = mock.createProject("Last", "D", "ST2LAST", 100n, [], "R", "C");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_PROJECTS_EXCEEDED);
  });

  it("allows owner to set platform fee", () => {
    mock.caller = "ST1OWNER";
    const result = mock.setPlatformFee(250);
    expect(result.ok).toBe(true);
    expect(mock.state.platformFeeRate).toBe(250);
  });

  it("rejects non-owner fee change", () => {
    const result = mock.setPlatformFee(100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });
});