import type { Doctor, DoctorId } from "../types";

// The clinic's fixed timetable. days: 0=Sun ... 6=Sat. Nobody works weekends.
export const DOCTORS: Doctor[] = [
  {
    id: "nadia",
    name: "Dr. Nadia Rehman",
    shortName: "Dr. Nadia",
    speciality: "General Physician",
    keywords: ["nadia", "rehman", "general", "physician", "general physician", "gp"],
    days: [1, 2, 3, 4, 5],
    start: "10:00",
    end: "13:00",
  },
  {
    id: "kashif",
    name: "Dr. Kashif Mir",
    shortName: "Dr. Kashif",
    speciality: "Dentist",
    keywords: ["kashif", "mir", "dentist", "dental", "tooth", "teeth", "daant", "dant"],
    days: [1, 3, 5],
    start: "15:00",
    end: "18:00",
  },
  {
    id: "amna",
    name: "Dr. Amna Farooq",
    shortName: "Dr. Amna",
    speciality: "Paediatrician (children)",
    keywords: ["amna", "farooq", "paediatrician", "pediatrician", "paediatric", "pediatric", "child", "children", "kids", "bacha", "bachay", "bachon"],
    days: [2, 4],
    start: "11:00",
    end: "14:00",
  },
];

export function getDoctor(id: DoctorId): Doctor {
  const doctor = DOCTORS.find((d) => d.id === id);
  if (!doctor) throw new Error(`Unknown doctor: ${id}`);
  return doctor;
}
