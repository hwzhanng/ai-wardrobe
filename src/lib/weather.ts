import { getEnv } from "@/lib/env";

export interface WeatherSnapshot {
  temperatureC: number;
  apparentTemperatureC: number;
  weatherCode: number;
  location: {
    city: string;
    admin1: string;
    country: string;
  };
}

async function reverseGeocode(lat: string, lon: string) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lon);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("accept-language", "zh-CN");

  const response = await fetch(url, {
    cache: "no-store",
    headers: {
      "User-Agent": "ai-wardrobe-local/1.0"
    }
  });
  if (!response.ok) {
    return { city: "未知城市", admin1: "", country: "" };
  }

  const payload = await response.json();
  const address = payload.address;
  if (!address) {
    return { city: "未知城市", admin1: "", country: "" };
  }

  return {
    city: String(address.city ?? address.town ?? address.state ?? payload.name ?? "未知城市"),
    admin1: String(address.state ?? ""),
    country: String(address.country ?? "")
  };
}

export async function fetchWeatherSnapshot(): Promise<WeatherSnapshot> {
  const { WEATHER_LAT, WEATHER_LON } = getEnv();
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", WEATHER_LAT);
  url.searchParams.set("longitude", WEATHER_LON);
  url.searchParams.set("current", "temperature_2m,apparent_temperature,weather_code");

  const [response, location] = await Promise.all([fetch(url, { cache: "no-store" }), reverseGeocode(WEATHER_LAT, WEATHER_LON)]);
  if (!response.ok) {
    throw new Error(`Weather API failed: ${response.status}`);
  }

  const payload = await response.json();
  return {
    temperatureC: Number(payload.current?.temperature_2m ?? 20),
    apparentTemperatureC: Number(payload.current?.apparent_temperature ?? payload.current?.temperature_2m ?? 20),
    weatherCode: Number(payload.current?.weather_code ?? 0),
    location
  };
}
