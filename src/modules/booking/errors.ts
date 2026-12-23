/**
 * Domain errors for the booking kernel. Each error carries a stable code so
 * callers (future server actions and API routes) can map failures to messages
 * without matching on free-form text.
 */
export class BookingError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class BookingValidationError extends BookingError {
  constructor(message: string) {
    super("BOOKING_VALIDATION", message);
  }
}

export class BookingSettingsError extends BookingError {
  constructor(message: string) {
    super("BOOKING_SETTINGS", message);
  }
}

export class RoomTypeNotFoundError extends BookingError {
  constructor(message = "Room type was not found or is not active.") {
    super("ROOM_TYPE_NOT_FOUND", message);
  }
}

export class GuestCapacityError extends BookingError {
  constructor(message: string) {
    super("GUEST_CAPACITY_EXCEEDED", message);
  }
}

export class RoomUnavailableError extends BookingError {
  constructor(message = "No room of this type is available for the selected stay.") {
    super("ROOM_UNAVAILABLE", message);
  }
}

export class PricingMatrixError extends BookingError {
  constructor(message: string) {
    super("PRICING_MATRIX_INVALID", message);
  }
}

export class RateRuleOverlapError extends BookingError {
  constructor(message: string) {
    super("RATE_RULE_OVERLAP", message);
  }
}

export class ReservationNotFoundError extends BookingError {
  constructor(message = "Reservation was not found.") {
    super("RESERVATION_NOT_FOUND", message);
  }
}

export class CancellationRequestNotFoundError extends BookingError {
  constructor(message = "Cancellation request was not found.") {
    super("CANCELLATION_REQUEST_NOT_FOUND", message);
  }
}

export class CancellationRequestDuplicateError extends BookingError {
  constructor(
    message = "A cancellation request is already awaiting review for this reservation.",
  ) {
    super("CANCELLATION_REQUEST_EXISTS", message);
  }
}

export class CancellationAlreadyReviewedError extends BookingError {
  constructor(message = "This cancellation request has already been reviewed.") {
    super("CANCELLATION_ALREADY_REVIEWED", message);
  }
}

export class ReservationNotCancellableError extends BookingError {
  constructor(message = "This reservation can no longer be cancelled.") {
    super("RESERVATION_NOT_CANCELLABLE", message);
  }
}

export class ReservationNotModifiableError extends BookingError {
  constructor(message = "Only pending or confirmed reservations can be modified before check-in.") {
    super("RESERVATION_NOT_MODIFIABLE", message);
  }
}

export class InvalidReservationTransitionError extends BookingError {
  constructor(message = "That reservation status transition is not allowed.") {
    super("INVALID_RESERVATION_TRANSITION", message);
  }
}

export class RoomBlockConflictError extends BookingError {
  constructor(message = "The room already has a reservation or block on one or more selected nights.") {
    super("ROOM_BLOCK_CONFLICT", message);
  }
}

export class RoomBlockNotFoundError extends BookingError {
  constructor(message = "Room block was not found.") {
    super("ROOM_BLOCK_NOT_FOUND", message);
  }
}

export class OfferNotFoundError extends BookingError {
  constructor(message = "Offer was not found.") {
    super("OFFER_NOT_FOUND", message);
  }
}

export class RoomNotFoundError extends BookingError {
  constructor(message = "Room was not found.") {
    super("ROOM_NOT_FOUND", message);
  }
}

export class StaffAuthorizationError extends BookingError {
  constructor(message = "Only an active staff member may perform this action.") {
    super("STAFF_UNAUTHORIZED", message);
  }
}
