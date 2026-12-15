// Turns a pending change into the Confirm / Cancel card the patient sees.
import { formatSlot, getDoctor } from "@/lib/clinic";
import type { PendingAction } from "@/lib/types";

export interface ConfirmCard {
  pendingId: number;
  type: PendingAction["type"];
  title: string;
  doctor: string;
  from?: string; // old slot (reschedule / cancel)
  to?: string;   // new slot (book / reschedule)
}

export function cardFor(pendingId: number, a: PendingAction): ConfirmCard {
  const doctor = getDoctor(a.doctorId);
  const docLabel = `${doctor.name} · ${doctor.speciality}`;
  if (a.type === "book") return { pendingId, type: a.type, title: "Book this appointment?", doctor: docLabel, to: formatSlot(a.slot) };
  if (a.type === "reschedule") {
    if (a.toDoctorId && a.toDoctorId !== a.doctorId) {
      const next = getDoctor(a.toDoctorId);
      return { pendingId, type: a.type, title: "Change doctor and time?", doctor: `${doctor.name} → ${next.name} · ${next.speciality}`, from: formatSlot(a.from), to: formatSlot(a.to) };
    }
    return { pendingId, type: a.type, title: "Move your appointment?", doctor: docLabel, from: formatSlot(a.from), to: formatSlot(a.to) };
  }
  return { pendingId, type: a.type, title: "Cancel this appointment?", doctor: docLabel, from: formatSlot(a.slot) };
}
