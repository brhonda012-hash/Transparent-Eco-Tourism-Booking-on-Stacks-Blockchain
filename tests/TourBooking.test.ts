import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_TOUR_ID = 101;
const ERR_INVALID_NAME = 102;
const ERR_INVALID_PRICE = 103;
const ERR_INVALID_SPOTS = 104;
const ERR_INVALID_DESCRIPTION = 105;
const ERR_INVALID_START_TIME = 106;
const ERR_INVALID_END_TIME = 107;
const ERR_INVALID_LOCATION = 108;
const ERR_INVALID_STATUS = 109;
const ERR_TOUR_NOT_FOUND = 110;
const ERR_TOUR_ALREADY_EXISTS = 111;
const ERR_NOT_AVAILABLE = 112;
const ERR_ALREADY_BOOKED = 113;
const ERR_INSUFFICIENT_FUNDS = 114;
const ERR_INSUFFICIENT_SPOTS = 115;
const ERR_TOUR_ENDED = 116;
const ERR_CANCEL_NOT_ALLOWED = 117;
const ERR_INVALID_CANCEL_FEE = 118;
const ERR_UPDATE_NOT_ALLOWED = 119;
const ERR_INVALID_UPDATE_PARAM = 120;
const ERR_MAX_TOURS_EXCEEDED = 121;
const ERR_INVALID_OPERATOR = 122;
const ERR_INVALID_REFUND_RATE = 123;
const ERR_INVALID_COMMISSION_RATE = 124;
const ERR_AUTHORITY_NOT_VERIFIED = 125;

interface Tour {
  name: string;
  description: string;
  price: number;
  spots: number;
  availableSpots: number;
  startTime: number;
  endTime: number;
  location: string;
  operator: string;
  status: boolean;
  timestamp: number;
}

interface Booking {
  bookingTime: number;
  status: boolean;
}

interface TourUpdate {
  updateName: string;
  updatePrice: number;
  updateSpots: number;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class TourBookingMock {
  state: {
    nextTourId: number;
    maxTours: number;
    creationFee: number;
    authorityContract: string | null;
    defaultRefundRate: number;
    defaultCommissionRate: number;
    tours: Map<number, Tour>;
    toursByName: Map<string, number>;
    bookings: Map<string, Booking>;
    tourUpdates: Map<number, TourUpdate>;
  } = {
    nextTourId: 0,
    maxTours: 1000,
    creationFee: 1000,
    authorityContract: null,
    defaultRefundRate: 50,
    defaultCommissionRate: 10,
    tours: new Map(),
    toursByName: new Map(),
    bookings: new Map(),
    tourUpdates: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxBalances: Map<string, number> = new Map([["ST1TEST", 10000]]);
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];
  contractCalls: Array<{ contract: string; method: string; args: any[] }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextTourId: 0,
      maxTours: 1000,
      creationFee: 1000,
      authorityContract: null,
      defaultRefundRate: 50,
      defaultCommissionRate: 10,
      tours: new Map(),
      toursByName: new Map(),
      bookings: new Map(),
      tourUpdates: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxBalances = new Map([["ST1TEST", 10000]]);
    this.stxTransfers = [];
    this.contractCalls = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxTours(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.maxTours = newMax;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  setDefaultRefundRate(newRate: number): Result<boolean> {
    if (newRate > 100) return { ok: false, value: ERR_INVALID_REFUND_RATE };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.defaultRefundRate = newRate;
    return { ok: true, value: true };
  }

  setDefaultCommissionRate(newRate: number): Result<boolean> {
    if (newRate > 20) return { ok: false, value: ERR_INVALID_COMMISSION_RATE };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.defaultCommissionRate = newRate;
    return { ok: true, value: true };
  }

  listTour(
    name: string,
    description: string,
    price: number,
    spots: number,
    startTime: number,
    endTime: number,
    location: string
  ): Result<number> {
    if (this.state.nextTourId >= this.state.maxTours) return { ok: false, value: ERR_MAX_TOURS_EXCEEDED };
    if (!name || name.length > 50) return { ok: false, value: ERR_INVALID_NAME };
    if (description.length > 200) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (price <= 0) return { ok: false, value: ERR_INVALID_PRICE };
    if (spots <= 0 || spots > 100) return { ok: false, value: ERR_INVALID_SPOTS };
    if (startTime <= this.blockHeight) return { ok: false, value: ERR_INVALID_START_TIME };
    if (endTime <= startTime) return { ok: false, value: ERR_INVALID_END_TIME };
    if (!location || location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (this.state.toursByName.has(name)) return { ok: false, value: ERR_TOUR_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextTourId;
    const tour: Tour = {
      name,
      description,
      price,
      spots,
      availableSpots: spots,
      startTime,
      endTime,
      location,
      operator: this.caller,
      status: true,
      timestamp: this.blockHeight,
    };
    this.state.tours.set(id, tour);
    this.state.toursByName.set(name, id);
    this.state.nextTourId++;
    return { ok: true, value: id };
  }

  getTour(id: number): Tour | null {
    return this.state.tours.get(id) || null;
  }

  bookTour(tourId: number): Result<boolean> {
    const tour = this.state.tours.get(tourId);
    if (!tour) return { ok: false, value: ERR_TOUR_NOT_FOUND };
    if (!tour.status) return { ok: false, value: ERR_NOT_AVAILABLE };
    if (tour.availableSpots <= 0) return { ok: false, value: ERR_INSUFFICIENT_SPOTS };
    const key = `${tourId}-${this.caller}`;
    if (this.state.bookings.has(key)) return { ok: false, value: ERR_ALREADY_BOOKED };
    const balance = this.stxBalances.get(this.caller) || 0;
    if (balance < tour.price) return { ok: false, value: ERR_INSUFFICIENT_FUNDS };
    if (this.blockHeight >= tour.startTime) return { ok: false, value: ERR_TOUR_ENDED };

    const commission = (tour.price * this.state.defaultCommissionRate) / 100;
    const netPrice = tour.price - commission;
    const conservationAmount = (tour.price * 20) / 100;
    const tokenReward = (tour.price * 10) / 1000;

    this.stxBalances.set(this.caller, balance - tour.price);
    this.stxBalances.set(tour.operator, (this.stxBalances.get(tour.operator) || 0) + netPrice);
    this.stxBalances.set(this.state.authorityContract!, (this.stxBalances.get(this.state.authorityContract!) || 0) + commission);
    this.stxTransfers.push({ amount: netPrice, from: this.caller, to: tour.operator });
    this.stxTransfers.push({ amount: commission, from: this.caller, to: this.state.authorityContract! });

    this.contractCalls.push({ contract: ".ConservationFund", method: "route-funds", args: [conservationAmount] });
    this.contractCalls.push({ contract: ".GreenToken", method: "mint", args: [this.caller, tokenReward] });

    this.state.bookings.set(key, { bookingTime: this.blockHeight, status: true });
    tour.availableSpots -= 1;
    this.state.tours.set(tourId, tour);
    return { ok: true, value: true };
  }

  cancelBooking(tourId: number): Result<boolean> {
    const tour = this.state.tours.get(tourId);
    if (!tour) return { ok: false, value: ERR_TOUR_NOT_FOUND };
    const key = `${tourId}-${this.caller}`;
    const booking = this.state.bookings.get(key);
    if (!booking || !booking.status) return { ok: false, value: ERR_CANCEL_NOT_ALLOWED };
    if (tour.startTime <= this.blockHeight + 24) return { ok: false, value: ERR_CANCEL_NOT_ALLOWED };

    const refundAmount = (tour.price * this.state.defaultRefundRate) / 100;
    this.stxBalances.set(this.caller, (this.stxBalances.get(this.caller) || 0) + refundAmount);
    this.stxBalances.set(tour.operator, (this.stxBalances.get(tour.operator) || 0) - refundAmount);
    this.stxTransfers.push({ amount: refundAmount, from: tour.operator, to: this.caller });

    booking.status = false;
    this.state.bookings.set(key, booking);
    tour.availableSpots += 1;
    this.state.tours.set(tourId, tour);
    return { ok: true, value: true };
  }

  updateTour(id: number, updateName: string, updatePrice: number, updateSpots: number): Result<boolean> {
    const tour = this.state.tours.get(id);
    if (!tour) return { ok: false, value: ERR_TOUR_NOT_FOUND };
    if (tour.operator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (tour.startTime <= this.blockHeight + 48) return { ok: false, value: ERR_UPDATE_NOT_ALLOWED };
    if (!updateName || updateName.length > 50) return { ok: false, value: ERR_INVALID_NAME };
    if (updatePrice <= 0) return { ok: false, value: ERR_INVALID_PRICE };
    if (updateSpots <= 0 || updateSpots > 100) return { ok: false, value: ERR_INVALID_SPOTS };
    if (this.state.toursByName.has(updateName) && this.state.toursByName.get(updateName) !== id) {
      return { ok: false, value: ERR_TOUR_ALREADY_EXISTS };
    }

    const updated: Tour = {
      ...tour,
      name: updateName,
      price: updatePrice,
      spots: updateSpots,
      availableSpots: updateSpots,
      timestamp: this.blockHeight,
    };
    this.state.tours.set(id, updated);
    this.state.toursByName.delete(tour.name);
    this.state.toursByName.set(updateName, id);
    this.state.tourUpdates.set(id, {
      updateName,
      updatePrice,
      updateSpots,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  closeTour(id: number): Result<boolean> {
    const tour = this.state.tours.get(id);
    if (!tour) return { ok: false, value: ERR_TOUR_NOT_FOUND };
    if (tour.operator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!tour.status) return { ok: false, value: ERR_INVALID_STATUS };
    tour.status = false;
    this.state.tours.set(id, tour);
    return { ok: true, value: true };
  }

  getTourCount(): Result<number> {
    return { ok: true, value: this.state.nextTourId };
  }

  checkTourExistence(name: string): Result<boolean> {
    return { ok: true, value: this.state.toursByName.has(name) };
  }
}

describe("TourBooking", () => {
  let contract: TourBookingMock;

  beforeEach(() => {
    contract = new TourBookingMock();
    contract.reset();
  });

  it("lists a tour successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const tour = contract.getTour(0);
    expect(tour?.name).toBe("EcoTour1");
    expect(tour?.description).toBe("Rainforest hike");
    expect(tour?.price).toBe(100);
    expect(tour?.spots).toBe(20);
    expect(tour?.availableSpots).toBe(20);
    expect(tour?.startTime).toBe(100);
    expect(tour?.endTime).toBe(200);
    expect(tour?.location).toBe("Amazon");
    expect(tour?.operator).toBe("ST1TEST");
    expect(tour?.status).toBe(true);
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate tour names", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    const result = contract.listTour(
      "EcoTour1",
      "Coral dive",
      200,
      15,
      150,
      250,
      "Great Barrier"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TOUR_ALREADY_EXISTS);
  });

  it("rejects tour listing without authority contract", () => {
    const result = contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid name", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.listTour(
      "",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_NAME);
  });

  it("rejects booking for non-existent tour", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.bookTour(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TOUR_NOT_FOUND);
  });

  it("cancels a booking successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    contract.blockHeight = 50;
    contract.bookTour(0);
    contract.blockHeight = 60;
    const result = contract.cancelBooking(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const tour = contract.getTour(0);
    expect(tour?.availableSpots).toBe(20);
  });

  it("rejects cancel for non-existent booking", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.cancelBooking(99);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TOUR_NOT_FOUND);
  });

  it("updates a tour successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "OldTour",
      "Old desc",
      100,
      20,
      100,
      200,
      "Old loc"
    );
    contract.blockHeight = 30;
    const result = contract.updateTour(0, "NewTour", 150, 25);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const tour = contract.getTour(0);
    expect(tour?.name).toBe("NewTour");
    expect(tour?.price).toBe(150);
    expect(tour?.spots).toBe(25);
    expect(tour?.availableSpots).toBe(25);
  });

  it("rejects update for non-operator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateTour(0, "NewTour", 150, 25);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("closes a tour successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    const result = contract.closeTour(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);

    const tour = contract.getTour(0);
    expect(tour?.status).toBe(false);
  });

  it("rejects close for non-operator", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    contract.caller = "ST3FAKE";
    const result = contract.closeTour(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("returns correct tour count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    contract.listTour(
      "EcoTour2",
      "Coral dive",
      200,
      15,
      150,
      250,
      "Great Barrier"
    );
    const result = contract.getTourCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks tour existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    const result = contract.checkTourExistence("EcoTour1");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkTourExistence("NonExistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses tour parameters with Clarity types", () => {
    const name = stringAsciiCV("EcoTour1");
    const desc = stringUtf8CV("Rainforest hike");
    const price = uintCV(100);
    expect(name.value).toBe("EcoTour1");
    expect(desc.value).toBe("Rainforest hike");
    expect(price.value).toEqual(BigInt(100));
  });

  it("rejects tour listing with max tours exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxTours = 1;
    contract.listTour(
      "EcoTour1",
      "Rainforest hike",
      100,
      20,
      100,
      200,
      "Amazon"
    );
    const result = contract.listTour(
      "EcoTour2",
      "Coral dive",
      200,
      15,
      150,
      250,
      "Great Barrier"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_TOURS_EXCEEDED);
  });

  it("sets default refund rate successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setDefaultRefundRate(60);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.defaultRefundRate).toBe(60);
  });

  it("rejects invalid default refund rate", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setDefaultRefundRate(101);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_REFUND_RATE);
  });
});