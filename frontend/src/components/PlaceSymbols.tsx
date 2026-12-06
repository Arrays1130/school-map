import { BookOpen, BriefcaseBusiness, DoorOpen, FlaskConical, Hospital, LocateFixed, MapPin, Search, ShieldCheck, Toilet, Utensils } from 'lucide-react'

const places = {
  classrooms: DoorOpen, labs: FlaskConical, offices: BriefcaseBusiness,
  restrooms: Toilet, safety: ShieldCheck, library: BookOpen, clinic: Hospital,
  canteen: Utensils, location: LocateFixed, destination: MapPin, search: Search,
}

export function PlaceSymbols() {
  return <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none' }}>
    <defs>{Object.entries(places).map(([key, Icon]) =>
      <symbol key={key} id={`place-${key}`} viewBox="0 0 24 24"><Icon size={24} /></symbol>
    )}</defs>
  </svg>
}
