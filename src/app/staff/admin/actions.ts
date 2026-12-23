"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseEgpToMinor } from "@/lib/money";
import { requireAdmin } from "@/lib/staff-session";
import {
  createRoomBlock,
  releaseRoomBlock,
} from "@/modules/admin/blocks";
import {
  createRoom,
  createRoomType,
  setRoomActive,
  updateBaseRateMatrix,
  updateRoom,
  updateRoomType,
} from "@/modules/admin/inventory";
import {
  createAdminOffer,
  createAdminRateRule,
  deleteAdminOffer,
  deleteAdminRateRule,
  setAdminOfferActive,
  updateAdminOffer,
} from "@/modules/admin/pricing";
import {
  BookingError,
  BookingValidationError,
} from "@/modules/booking/errors";
import { initialStaffActionState, type StaffActionState } from "@/modules/staff/presentation";

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function readInteger(formData: FormData, key: string, label: string): number {
  const raw = readString(formData, key).trim();
  if (!/^\d+$/.test(raw)) {
    throw new BookingValidationError(`${label} must be a whole number.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new BookingValidationError(`${label} is too large.`);
  }
  return value;
}

function readRateMatrix(formData: FormData, maxGuests: number): Record<number, number> {
  if (!Number.isInteger(maxGuests) || maxGuests < 1 || maxGuests > 20) {
    throw new BookingValidationError("Maximum guests must be a whole number between 1 and 20.");
  }
  const rates: Record<number, number> = {};
  for (let guestCount = 1; guestCount <= maxGuests; guestCount += 1) {
    const raw = readString(formData, `rate_${guestCount}`);
    const minor = parseEgpToMinor(raw);
    if (minor === null || minor <= 0) {
      throw new BookingValidationError(
        `Enter a positive EGP nightly rate for ${guestCount} guest${guestCount === 1 ? "" : "s"}.`,
      );
    }
    rates[guestCount] = minor;
  }
  return rates;
}

function readChecked(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "true" || value === "on" || value === "1";
}

function failed(error: unknown, fallback: string): StaffActionState {
  if (error instanceof BookingError) {
    return { status: "error", message: error.message };
  }
  console.error("Admin action failed", error);
  return { status: "error", message: fallback };
}

function finish(path: string, notice: string): never {
  revalidatePath("/staff", "layout");
  redirect(`${path}?notice=${encodeURIComponent(notice)}`);
}

export async function createRoomTypeAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const maxGuests = readInteger(formData, "maxGuests", "Maximum guests");
    await createRoomType({
      actorUserId: user.id,
      name: readString(formData, "name"),
      slug: readString(formData, "slug"),
      description: readString(formData, "description"),
      maxGuests,
      sortOrder: readInteger(formData, "sortOrder", "Sort order"),
      amenities: readString(formData, "amenities")
        .split(/\r?\n|,/)
        .map((item) => item.trim())
        .filter(Boolean),
      active: readChecked(formData, "active"),
      rates: readRateMatrix(formData, maxGuests),
    });
  } catch (error) {
    return failed(error, "Could not create the room type just now.");
  }
  finish("/staff/admin/rooms", "room-type-created");
}

export async function updateRoomTypeAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const roomTypeId = readString(formData, "roomTypeId").trim();
    if (!roomTypeId) {
      throw new BookingValidationError("A room type id is required.");
    }
    const maxGuests = readInteger(formData, "maxGuests", "Maximum guests");
    await updateRoomType({
      actorUserId: user.id,
      roomTypeId,
      name: readString(formData, "name"),
      slug: readString(formData, "slug"),
      description: readString(formData, "description"),
      maxGuests,
      sortOrder: readInteger(formData, "sortOrder", "Sort order"),
      amenities: readString(formData, "amenities")
        .split(/\r?\n|,/)
        .map((item) => item.trim())
        .filter(Boolean),
      active: readChecked(formData, "active"),
      rates: readRateMatrix(formData, maxGuests),
    });
  } catch (error) {
    return failed(error, "Could not update the room type just now.");
  }
  finish("/staff/admin/rooms", "room-type-updated");
}

export async function updateBaseRatesAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const roomTypeId = readString(formData, "roomTypeId").trim();
    if (!roomTypeId) {
      throw new BookingValidationError("A room type is required.");
    }
    const maxGuests = readInteger(formData, "maxGuests", "Maximum guests");
    await updateBaseRateMatrix({
      actorUserId: user.id,
      roomTypeId,
      rates: readRateMatrix(formData, maxGuests),
    });
  } catch (error) {
    return failed(error, "Could not update the base rate matrix just now.");
  }
  finish("/staff/admin/rates", "rates-updated");
}

export async function createRoomAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    await createRoom({
      actorUserId: user.id,
      roomTypeId: readString(formData, "roomTypeId"),
      label: readString(formData, "label"),
      notes: readString(formData, "notes") || null,
      active: readChecked(formData, "active"),
    });
  } catch (error) {
    return failed(error, "Could not add the room just now.");
  }
  finish("/staff/admin/rooms", "room-created");
}

export async function updateRoomAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const roomId = readString(formData, "roomId").trim();
    if (!roomId) {
      throw new BookingValidationError("A room id is required.");
    }
    const roomTypeId = readString(formData, "roomTypeId").trim();
    await updateRoom({
      actorUserId: user.id,
      roomId,
      roomTypeId: roomTypeId || undefined,
      label: readString(formData, "label"),
      notes: readString(formData, "notes") || null,
      active: readChecked(formData, "active"),
    });
  } catch (error) {
    return failed(error, "Could not update the room just now.");
  }
  finish("/staff/admin/rooms", "room-updated");
}

export async function setRoomActiveAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const roomId = readString(formData, "roomId").trim();
    if (!roomId) {
      throw new BookingValidationError("A room id is required.");
    }
    await setRoomActive({
      actorUserId: user.id,
      roomId,
      active: readString(formData, "active") === "true",
    });
  } catch (error) {
    return failed(error, "Could not change the room status just now.");
  }
  finish("/staff/admin/rooms", "room-updated");
}

export async function createRoomBlockAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    await createRoomBlock({
      actorUserId: user.id,
      roomId: readString(formData, "roomId"),
      startDate: readString(formData, "startDate"),
      endDate: readString(formData, "endDate"),
      reason: readString(formData, "reason"),
    });
  } catch (error) {
    return failed(error, "Could not create the room block just now.");
  }
  finish("/staff/admin/blocks", "block-created");
}

export async function releaseRoomBlockAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const blockId = readString(formData, "blockId").trim();
    if (!blockId) {
      throw new BookingValidationError("A block id is required.");
    }
    await releaseRoomBlock({ actorUserId: user.id, blockId });
  } catch (error) {
    return failed(error, "Could not release the room block just now.");
  }
  finish("/staff/admin/blocks", "block-released");
}

export async function createRateRuleAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const maxGuests = readInteger(formData, "maxGuests", "Maximum guests");
    await createAdminRateRule({
      actorUserId: user.id,
      roomTypeId: readString(formData, "roomTypeId"),
      label: readString(formData, "label"),
      startDate: readString(formData, "startDate"),
      endDate: readString(formData, "endDate"),
      rates: readRateMatrix(formData, maxGuests),
    });
  } catch (error) {
    return failed(error, "Could not create the rate rule just now.");
  }
  finish("/staff/admin/rates", "rate-rule-created");
}

export async function deleteRateRuleAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const rateRuleId = readString(formData, "rateRuleId").trim();
    if (!rateRuleId) {
      throw new BookingValidationError("A rate rule id is required.");
    }
    await deleteAdminRateRule({ actorUserId: user.id, rateRuleId });
  } catch (error) {
    return failed(error, "Could not delete the rate rule just now.");
  }
  finish("/staff/admin/rates", "rate-rule-deleted");
}

function readOfferForm(formData: FormData) {
  const description = readString(formData, "description");
  return {
    name: readString(formData, "name"),
    description: description || null,
    discountPercent: readString(formData, "discountPercent"),
    minNights: readInteger(formData, "minNights", "Minimum nights"),
    validFrom: readString(formData, "validFrom"),
    validTo: readString(formData, "validTo"),
    active: readChecked(formData, "active"),
    roomTypeIds: formData
      .getAll("roomTypeIds")
      .filter((value): value is string => typeof value === "string"),
  };
}

export async function createOfferAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    await createAdminOffer({ actorUserId: user.id, ...readOfferForm(formData) });
  } catch (error) {
    return failed(error, "Could not create the offer just now.");
  }
  finish("/staff/admin/offers", "offer-created");
}

export async function updateOfferAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const offerId = readString(formData, "offerId").trim();
    if (!offerId) {
      throw new BookingValidationError("An offer id is required.");
    }
    await updateAdminOffer({ actorUserId: user.id, offerId, ...readOfferForm(formData) });
  } catch (error) {
    return failed(error, "Could not update the offer just now.");
  }
  finish("/staff/admin/offers", "offer-updated");
}

export async function setOfferActiveAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const offerId = readString(formData, "offerId").trim();
    if (!offerId) {
      throw new BookingValidationError("An offer id is required.");
    }
    await setAdminOfferActive({
      actorUserId: user.id,
      offerId,
      active: readString(formData, "active") === "true",
    });
  } catch (error) {
    return failed(error, "Could not change the offer status just now.");
  }
  finish("/staff/admin/offers", "offer-updated");
}

export async function deleteOfferAction(
  _previousState: StaffActionState = initialStaffActionState,
  formData: FormData,
): Promise<StaffActionState> {
  void _previousState;
  const { user } = await requireAdmin();
  try {
    const offerId = readString(formData, "offerId").trim();
    if (!offerId) {
      throw new BookingValidationError("An offer id is required.");
    }
    await deleteAdminOffer({ actorUserId: user.id, offerId });
  } catch (error) {
    return failed(error, "Could not delete the offer just now.");
  }
  finish("/staff/admin/offers", "offer-deleted");
}
