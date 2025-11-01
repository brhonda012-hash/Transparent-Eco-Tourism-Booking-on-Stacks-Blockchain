import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV, principalCV, buffCV, boolCV, optionalCV, someCV, listCV, tupleCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_BOOKING_ID = 101;
const ERR_INVALID_ENTRY_TYPE = 102;
const ERR_INVALID_AMOUNT = 103;
const ERR_INVALID_RECIPIENT = 104;
const ERR_ENTRY_ALREADY_EXISTS = 105;
const ERR_LEDGER_NOT_FOUND = 106;
const ERR_INVALID_TIMESTAMP = 107;
const ERR_AUTHORITY_NOT_VERIFIED = 108;
const ERR_INVALID_METADATA = 109;
const ERR_MAX_ENTRIES_EXCEEDED = 110;
const ERR_INVALID_QUERY_PARAM = 111;
const ERR_INVALID_UPDATE_PARAM = 112;
const ERR_UPDATE_NOT_ALLOWED = 113;
const ERR_INVALID_STATUS = 114;
const ERR_INVALID_CATEGORY = 115;
const ERR_INVALID_LOCATION = 116;
const ERR_INVALID_CURRENCY = 117;
const ERR_INVALID_HASH = 118;
const ERR_INVALID_BATCH_SIZE = 119;
const ERR_BATCH_FAILED = 120;

interface Entry {
  bookingId: number;
  entryType: string;
  amount: number;
  recipient: string;
  timestamp: number;
  hash: Buffer;
  category: string;
  location: string;
  currency: string;
  metadata: string;
  status: boolean;
}

interface EntryUpdate {
  updateTimestamp: number;
  updater: string;
  newAmount: number;
  newStatus: boolean;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class TransparencyLedgerMock {
  state: {
    nextEntryId: number;
    maxEntries: number;
    loggingFee: number;
    authorityContract: string | null;
    owner: string;
    activeStatus: boolean;
    ledger: Map<number, Entry>;
    entriesByBooking: Map<number, number[]>;
    entriesByRecipient: Map<string, number[]>;
    entryUpdates: Map<number, EntryUpdate>;
  } = {
    nextEntryId: 0,
    maxEntries: 100000,
    loggingFee: 10,
    authorityContract: null,
    owner: "ST1TEST",
    activeStatus: true,
    ledger: new Map(),
    entriesByBooking: new Map(),
    entriesByRecipient: new Map(),
    entryUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextEntryId: 0,
      maxEntries: 100000,
      loggingFee: 10,
      authorityContract: null,
      owner: "ST1TEST",
      activeStatus: true,
      ledger: new Map(),
      entriesByBooking: new Map(),
      entriesByRecipient: new Map(),
      entryUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.caller !== this.state.owner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (contractPrincipal === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (this.state.authorityContract !== null) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxEntries(newMax: number): Result<boolean> {
    if (this.caller !== this.state.owner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.maxEntries = newMax;
    return { ok: true, value: true };
  }

  setLoggingFee(newFee: number): Result<boolean> {
    if (this.caller !== this.state.owner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newFee < 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.loggingFee = newFee;
    return { ok: true, value: true };
  }

  toggleActiveStatus(): Result<boolean> {
    if (this.caller !== this.state.owner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.activeStatus = !this.state.activeStatus;
    return { ok: true, value: this.state.activeStatus };
  }

  logEntry(
    bookingId: number,
    entryType: string,
    amount: number,
    recipient: string,
    category: string,
    location: string,
    currency: string,
    metadata: string,
    entryHash: Buffer
  ): Result<number> {
    if (!this.state.activeStatus) return { ok: false, value: ERR_INVALID_STATUS };
    if (this.state.nextEntryId >= this.state.maxEntries) return { ok: false, value: ERR_MAX_ENTRIES_EXCEEDED };
    if (bookingId <= 0) return { ok: false, value: ERR_INVALID_BOOKING_ID };
    if (!entryType || entryType.length > 20) return { ok: false, value: ERR_INVALID_ENTRY_TYPE };
    if (amount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (recipient === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (!["tour", "conservation", "reward"].includes(category)) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (!location || location.length > 50) return { ok: false, value: ERR_INVALID_LOCATION };
    if (!["STX", "USD", "BTC"].includes(currency)) return { ok: false, value: ERR_INVALID_CURRENCY };
    if (metadata.length > 200) return { ok: false, value: ERR_INVALID_METADATA };
    if (entryHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.loggingFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextEntryId;
    const entry: Entry = {
      bookingId,
      entryType,
      amount,
      recipient,
      timestamp: this.blockHeight,
      hash: entryHash,
      category,
      location,
      currency,
      metadata,
      status: true,
    };
    this.state.ledger.set(id, entry);

    const bookingEntries = this.state.entriesByBooking.get(bookingId) || [];
    if (bookingEntries.length < 50) bookingEntries.push(id);
    this.state.entriesByBooking.set(bookingId, bookingEntries);

    const recipientEntries = this.state.entriesByRecipient.get(recipient) || [];
    if (recipientEntries.length < 50) recipientEntries.push(id);
    this.state.entriesByRecipient.set(recipient, recipientEntries);

    this.state.nextEntryId++;
    return { ok: true, value: id };
  }

  updateEntry(entryId: number, newAmount: number, newStatus: boolean): Result<boolean> {
    const entry = this.state.ledger.get(entryId);
    if (!entry) return { ok: false, value: ERR_LEDGER_NOT_FOUND };
    if (this.caller !== entry.recipient) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newAmount <= 0) return { ok: false, value: ERR_INVALID_AMOUNT };

    const updated: Entry = {
      ...entry,
      amount: newAmount,
      status: newStatus,
      timestamp: this.blockHeight,
    };
    this.state.ledger.set(entryId, updated);
    this.state.entryUpdates.set(entryId, {
      updateTimestamp: this.blockHeight,
      updater: this.caller,
      newAmount,
      newStatus,
    });
    return { ok: true, value: true };
  }

  logBatchEntries(entries: Array<{ bookingId: number; entryType: string; amount: number; recipient: string; category: string; location: string; currency: string; metadata: string; entryHash: Buffer }>): Result<number> {
    const batchSize = entries.length;
    if (batchSize <= 0 || batchSize > 10) return { ok: false, value: ERR_INVALID_BATCH_SIZE };
    let count = 0;
    for (const entry of entries) {
      const result = this.logEntry(
        entry.bookingId,
        entry.entryType,
        entry.amount,
        entry.recipient,
        entry.category,
        entry.location,
        entry.currency,
        entry.metadata,
        entry.entryHash
      );
      if (!result.ok) return { ok: false, value: ERR_BATCH_FAILED };
      count++;
    }
    return { ok: true, value: count };
  }

  getEntry(id: number): Entry | undefined {
    return this.state.ledger.get(id);
  }

  getEntryUpdates(id: number): EntryUpdate | undefined {
    return this.state.entryUpdates.get(id);
  }

  getEntriesForBooking(bookingId: number): number[] | undefined {
    return this.state.entriesByBooking.get(bookingId);
  }

  getEntriesForRecipient(recipient: string): number[] | undefined {
    return this.state.entriesByRecipient.get(recipient);
  }

  getTotalEntries(): Result<number> {
    return { ok: true, value: this.state.nextEntryId };
  }

  transferOwnership(newOwner: string): Result<boolean> {
    if (this.caller !== this.state.owner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newOwner === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_RECIPIENT };
    this.state.owner = newOwner;
    return { ok: true, value: true };
  }
}

describe("TransparencyLedger", () => {
  let contract: TransparencyLedgerMock;

  beforeEach(() => {
    contract = new TransparencyLedgerMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_RECIPIENT);
  });

  it("sets logging fee successfully", () => {
    const result = contract.setLoggingFee(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.loggingFee).toBe(20);
  });

  it("toggles active status successfully", () => {
    const result = contract.toggleActiveStatus();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(false);
    expect(contract.state.activeStatus).toBe(false);
  });

  it("logs an entry successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const entryHash = Buffer.alloc(32);
    const result = contract.logEntry(
      1,
      "payment",
      100,
      "ST3RECIP",
      "tour",
      "Forest",
      "STX",
      "Test meta",
      entryHash
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const entry = contract.getEntry(0);
    expect(entry?.bookingId).toBe(1);
    expect(entry?.entryType).toBe("payment");
    expect(entry?.amount).toBe(100);
    expect(entry?.recipient).toBe("ST3RECIP");
    expect(entry?.category).toBe("tour");
    expect(entry?.location).toBe("Forest");
    expect(entry?.currency).toBe("STX");
    expect(entry?.metadata).toBe("Test meta");
    expect(entry?.status).toBe(true);
    expect(contract.stxTransfers).toEqual([{ amount: 10, from: "ST1TEST", to: "ST2TEST" }]);
    expect(contract.getEntriesForBooking(1)).toEqual([0]);
    expect(contract.getEntriesForRecipient("ST3RECIP")).toEqual([0]);
  });

  it("rejects log entry without authority", () => {
    const entryHash = Buffer.alloc(32);
    const result = contract.logEntry(
      1,
      "payment",
      100,
      "ST3RECIP",
      "tour",
      "Forest",
      "STX",
      "Test meta",
      entryHash
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid amount in log entry", () => {
    contract.setAuthorityContract("ST2TEST");
    const entryHash = Buffer.alloc(32);
    const result = contract.logEntry(
      1,
      "payment",
      0,
      "ST3RECIP",
      "tour",
      "Forest",
      "STX",
      "Test meta",
      entryHash
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AMOUNT);
  });

  it("updates an entry successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const entryHash = Buffer.alloc(32);
    contract.logEntry(
      1,
      "payment",
      100,
      "ST3RECIP",
      "tour",
      "Forest",
      "STX",
      "Test meta",
      entryHash
    );
    contract.caller = "ST3RECIP";
    const result = contract.updateEntry(0, 200, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const entry = contract.getEntry(0);
    expect(entry?.amount).toBe(200);
    expect(entry?.status).toBe(false);
    const update = contract.getEntryUpdates(0);
    expect(update?.newAmount).toBe(200);
    expect(update?.newStatus).toBe(false);
    expect(update?.updater).toBe("ST3RECIP");
  });

  it("rejects update by non-recipient", () => {
    contract.setAuthorityContract("ST2TEST");
    const entryHash = Buffer.alloc(32);
    contract.logEntry(
      1,
      "payment",
      100,
      "ST3RECIP",
      "tour",
      "Forest",
      "STX",
      "Test meta",
      entryHash
    );
    const result = contract.updateEntry(0, 200, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("logs batch entries successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const entryHash1 = Buffer.alloc(32);
    const entryHash2 = Buffer.alloc(32);
    const entries = [
      {
        bookingId: 1,
        entryType: "payment",
        amount: 100,
        recipient: "ST3RECIP",
        category: "tour",
        location: "Forest",
        currency: "STX",
        metadata: "Test1",
        entryHash: entryHash1,
      },
      {
        bookingId: 2,
        entryType: "donation",
        amount: 50,
        recipient: "ST4RECIP",
        category: "conservation",
        location: "River",
        currency: "USD",
        metadata: "Test2",
        entryHash: entryHash2,
      },
    ];
    const result = contract.logBatchEntries(entries);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
    expect(contract.getTotalEntries().value).toBe(2);
  });

  it("rejects invalid batch size", () => {
    const result = contract.logBatchEntries([]);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_BATCH_SIZE);
  });

  it("transfers ownership successfully", () => {
    const result = contract.transferOwnership("ST4NEW");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.owner).toBe("ST4NEW");
  });

  it("rejects ownership transfer by non-owner", () => {
    contract.caller = "ST5FAKE";
    const result = contract.transferOwnership("ST4NEW");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });
});