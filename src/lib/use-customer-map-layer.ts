import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCity } from "@/lib/city-scope";
import { getCustomerMapPins } from "@/lib/customer-map.functions";
import { clusterCustomerPins, CUSTOMER_PIN_COLOUR, CUSTOMERS_DEFAULT_ON, type CustomerMapPin } from "@/lib/customer-map-pins";

type Bounds = { south: number; north: number; west: number; east: number; zoom: number };

/** Owns only its customer markers/control. Never moves the camera for individual pins or touches existing overlays. */
export function useCustomerMapLayer(explicitCityId?: string) {
  const { cityId } = useCity();
  const scope = explicitCityId ?? cityId;
  // Google Maps is browser-only and arrives through each existing map's loader.
  const [map, attach] = useState<any>(null);
  const [on, setOn] = useState(CUSTOMERS_DEFAULT_ON);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const fetchPins = useServerFn(getCustomerMapPins);
  useEffect(() => {
    if (!map) return;
    setBounds(null);
    const read = () => {
      const b = map.getBounds();
      if (!b) return;
      const sw = b.getSouthWest(), ne = b.getNorthEast();
      setBounds({ south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng(), zoom: map.getZoom() ?? 13 });
    };
    const listener = map.addListener("idle", read);
    read();
    return () => listener.remove();
  }, [map]);
  const query = useInfiniteQuery({
    queryKey: ["customer-map-pins", scope, bounds?.south, bounds?.west, bounds?.north, bounds?.east],
    initialPageParam: "",
    queryFn: ({ pageParam }) => fetchPins({ data: { cityId: scope === "all" ? null : scope, south: bounds!.south, north: bounds!.north, west: bounds!.west, east: bounds!.east, cursor: pageParam } }),
    getNextPageParam: page => page.nextCursor ?? undefined,
    enabled: !!map && !!bounds && on,
    staleTime: 30_000,
    gcTime: 60_000,
    retry: false,
  });
  useEffect(() => {
    if (on && query.hasNextPage && !query.isFetchingNextPage && !query.isError) void query.fetchNextPage();
  }, [on, query.hasNextPage, query.isFetchingNextPage, query.isError, query.fetchNextPage]);
  const pins = useMemo(() => query.data?.pages.flatMap(p => p.pins) ?? [], [query.data]);
  useEffect(() => {
    if (!map) return;
    const g = window.google.maps;
    const control = document.createElement("div");
    control.className = "m-2 flex flex-col items-end gap-1";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Customers";
    button.className = "rounded-md border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground shadow-sm";
    button.setAttribute("aria-pressed", String(on));
    button.setAttribute("aria-label", "Customers");
    button.onclick = () => setOn(v => !v);
    control.appendChild(button);
    const status = document.createElement("span");
    status.className = "rounded bg-card px-2 text-xs text-muted-foreground";
    status.setAttribute("role", "status");
    status.textContent = !on ? "Hidden" : query.isError ? "Customers unavailable" : query.isFetching ? "Loading customers…" : `${pins.length} customer locations`;
    control.appendChild(status);
    const list = map.controls[g.ControlPosition.RIGHT_TOP];
    list.push(control);
    return () => { for (let i = 0; i < list.getLength(); i++) if (list.getAt(i) === control) { list.removeAt(i); break; } };
  }, [map, on, query.isError, query.isFetching, pins.length]);
  useEffect(() => {
    if (!map || !on || !bounds || query.isError) return;
    const g = window.google.maps;
    const info = new g.InfoWindow({ disableAutoPan: true });
    const detail = (entries: CustomerMapPin[]) => {
      const root = document.createElement("div");
      root.style.cssText = "max-height:220px;overflow:auto;color:#111827;font-size:13px;max-width:280px";
      for (const p of entries) {
        const row = document.createElement("div");
        row.style.cssText = "padding:6px 0";
        const name = document.createElement("strong"); name.textContent = p.full_name || "Customer";
        const count = document.createElement("div"); count.textContent = `${p.booking_count} total booking${p.booking_count === 1 ? "" : "s"}`;
        const phone = document.createElement("div"); phone.textContent = p.phone ?? "";
        row.append(name, count, phone); root.appendChild(row);
      }
      return root;
    };
    const markers = clusterCustomerPins(pins, bounds.zoom).map(c => {
      const grouped = c.pins.length > 1;
      const marker = new g.Marker({ map, position: { lat: c.lat, lng: c.lng }, title: grouped ? `${c.pins.length} customer locations` : c.pins[0]?.full_name || "Customer", zIndex: 2,
        icon: grouped ? { path: g.SymbolPath.CIRCLE, scale: 14, fillColor: CUSTOMER_PIN_COLOUR, fillOpacity: 1, strokeColor: "#FFFFFF", strokeWeight: 2 } : { path: "M0,0 C-3,-4 -8,-10 -8,-15 A8,8 0 1,1 8,-15 C8,-10 3,-4 0,0 Z", scale: 1, fillColor: CUSTOMER_PIN_COLOUR, fillOpacity: 1, strokeColor: "#FFFFFF", strokeWeight: 1.5, anchor: new g.Point(0, 0) },
        ...(grouped ? { label: { text: String(c.pins.length), color: "#FFFFFF", fontSize: "11px", fontWeight: "700" } } : {}),
      });
      const click = marker.addListener("click", () => {
        if (grouped && bounds.zoom < 20) { map.panTo({ lat: c.lat, lng: c.lng }); map.setZoom(Math.min(bounds.zoom + 2, 20)); }
        else { info.setContent(detail(c.pins)); info.open({ map, anchor: marker }); }
      });
      return { marker, click };
    });
    return () => { info.close(); for (const { marker, click } of markers) { click.remove(); marker.setMap(null); } };
  }, [map, on, bounds, pins, query.isError, scope]);
  return attach;
}
