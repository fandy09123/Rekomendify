import { describe, expect, test } from "bun:test";
import { distanceBetweenCoordinatesKm, GEOLOCATION_OPTIONS } from "../src/lib/geo.ts";

describe("geolocation onboarding", () => {
  test("uses the agreed rural GPS timeout and cached-position window", () => {
    expect(GEOLOCATION_OPTIONS.timeout).toBe(8000);
    expect(GEOLOCATION_OPTIONS.maximumAge).toBe(60000);
    expect(GEOLOCATION_OPTIONS.enableHighAccuracy).toBe(false);
  });

  test("sort distance is a finite Haversine distance and rejects missing coordinates", () => {
    expect(distanceBetweenCoordinatesKm("0,0", "0,1")).toBeCloseTo(111.19, 1);
    expect(distanceBetweenCoordinatesKm(null, "0,1")).toBeNull();
    expect(distanceBetweenCoordinatesKm("91,0", "0,1")).toBeNull();
  });
});