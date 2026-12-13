import type { Airport } from "../types";

// Airport fixtures for tests. Coordinates are airport reference points.
const airport = (
  iata: string,
  icao: string,
  city: string,
  countryCode: string,
  lat: number,
  lng: number,
  elevationFt: number,
  timezone: string,
): Airport => ({
  iata,
  icao,
  name: `${city} Airport`,
  city,
  country: countryCode,
  countryCode,
  position: { lat, lng },
  elevationFt,
  timezone,
});

export const ZRH = airport("ZRH", "LSZH", "Zurich", "CH", 47.4647, 8.5492, 1416, "Europe/Zurich");
export const GVA = airport("GVA", "LSGG", "Geneva", "CH", 46.2381, 6.1089, 1411, "Europe/Zurich");
export const LHR = airport("LHR", "EGLL", "London", "GB", 51.47, -0.4543, 83, "Europe/London");
export const JFK = airport("JFK", "KJFK", "New York", "US", 40.6413, -73.7781, 13, "America/New_York");
export const SIN = airport("SIN", "WSSS", "Singapore", "SG", 1.3644, 103.9915, 22, "Asia/Singapore");
export const NRT = airport("NRT", "RJAA", "Tokyo", "JP", 35.765, 140.386, 141, "Asia/Tokyo");
export const SFO = airport("SFO", "KSFO", "San Francisco", "US", 37.619, -122.375, 13, "America/Los_Angeles");
export const BSL = airport("BSL", "LFSB", "Basel", "FR", 47.59, 7.5291, 885, "Europe/Paris");
export const TLV = airport("TLV", "LLBG", "Tel Aviv", "IL", 32.0114, 34.8867, 135, "Asia/Jerusalem");
