import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "@/lib/google-maps-loader";
import { useCustomerMapLayer } from "@/lib/use-customer-map-layer";

/** Existing Current/New merchant location preview, with the shared customer overlay. */
export function LocationReviewMap({ label, lat, lng }: { label: string; lat: number; lng: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const attachCustomers = useCustomerMapLayer();
  const [error, setError] = useState(false);
  useEffect(() => {
    let dead = false;
    let marker: any;
    loadGoogleMaps().then(() => {
      if (dead || !ref.current) return;
      const g = window.google.maps;
      const map = new g.Map(ref.current, { center: { lat, lng }, zoom: 16, clickableIcons: false });
      marker = new g.Marker({ map, position: { lat, lng }, title: label });
      attachCustomers(map);
    }).catch(() => { if (!dead) setError(true); });
    return () => { dead = true; marker?.setMap(null); };
  }, [lat, lng, label, attachCustomers]);
  return error ? <p role="alert" className="text-sm text-destructive">Map could not load.</p> : <div ref={ref} aria-label={`${label} location map`} className="h-48 w-full rounded border border-border" />;
}
