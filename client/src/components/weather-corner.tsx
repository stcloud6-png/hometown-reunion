import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** One stored daily reading (public.weather_daily). Info only. */
export interface WeatherRow {
  city: string;
  observed_on: string;
  temp_f: number | string | null;
  high_f: number | string | null;
  low_f: number | string | null;
  weather_code: number | null;
  fetched_at: string;
}

/** WMO weather code (Open-Meteo) → icon + words. */
function describe(code: number | null): { Icon: typeof Sun; text: string } {
  if (code == null) return { Icon: Cloud, text: "" };
  if (code === 0) return { Icon: Sun, text: "Clear" };
  if (code <= 2) return { Icon: CloudSun, text: "Partly cloudy" };
  if (code === 3) return { Icon: Cloud, text: "Cloudy" };
  if (code <= 48) return { Icon: CloudFog, text: "Fog" };
  if (code <= 57) return { Icon: CloudDrizzle, text: "Drizzle" };
  if (code <= 67 || (code >= 80 && code <= 82)) return { Icon: CloudRain, text: "Rain" };
  if (code <= 77 || code === 85 || code === 86) return { Icon: CloudSnow, text: "Snow" };
  return { Icon: CloudLightning, text: "Thunderstorms" };
}

const num = (v: number | string | null) => (v == null || v === "" ? null : Math.round(Number(v)));
const SHORT: Record<string, string> = { "Orlando, FL": "Orlando", "Panama City": "Panama" };

/**
 * A small weather icon in the corner of the front page (owner, 2026-12-19). Hover or keyboard focus shows the
 * current temps; a click or tap opens the Reunion Weather planner.
 */
export function WeatherCorner({ rows, className }: { rows: WeatherRow[]; className?: string }) {
  const latest = new Map<string, WeatherRow>();
  for (const r of rows) {
    const cur = latest.get(r.city);
    if (!cur || r.observed_on > cur.observed_on) latest.set(r.city, r);
  }
  const cities = ["Orlando, FL", "Panama City"].map((c) => latest.get(c)).filter(Boolean) as WeatherRow[];
  const temps = cities.map((r) => ({ city: SHORT[r.city] ?? r.city, t: num(r.temp_f), ...describe(r.weather_code) }));
  const spoken = temps.filter((c) => c.t != null).map((c) => `${c.city} ${c.t}\u00b0F`).join(", ");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a href="#/weather" aria-label={`Current temps \u2013 plan your Reunion Weather${spoken ? `. ${spoken}` : ""}`} data-testid="link-weather-page"
          className={cn("flex h-10 w-10 items-center justify-center rounded-full border bg-card/80 text-muted-foreground shadow-sm transition-colors hover:border-foreground/40 hover:text-foreground", className)}>
          <CloudSun className="h-5 w-5" aria-hidden="true" />
        </a>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" className="text-xs" data-testid="weather-corner">
        <p className="font-medium">Current Temps &ndash; plan your Reunion Weather</p>
        {temps.length > 0 && (
          <p className="mt-1 flex items-center gap-4">
            {temps.map(({ city, t, Icon }) => (
              <span key={city} className="flex items-center gap-1" data-testid={`weather-${city}`}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> <span className="font-medium">{city}</span> {t != null && <span>{t}&deg;F</span>}
              </span>
            ))}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
