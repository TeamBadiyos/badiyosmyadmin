export type CustomerMapPin = { id: string; lat: number; lng: number; full_name: string | null; phone: string | null; booking_count: number };
export type CustomerPinCluster = { lat: number; lng: number; pins: CustomerMapPin[] };
export const CUSTOMER_PIN_COLOUR = "#4338CA"; // Indigo, distinct from existing blue zone-edit and red/green job markers.
export const CUSTOMERS_DEFAULT_ON = true;

/** Screen-space proximity; zooming expands distances and separates groups. */
export function clusterCustomerPins(pins: readonly CustomerMapPin[], zoom: number): CustomerPinCluster[] {
  const scale = 256 * 2 ** zoom;
  const points = pins.filter(pin => Number.isFinite(pin.lat) && Number.isFinite(pin.lng) && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180).map(pin => {
    const sin = Math.sin(Math.max(-85, Math.min(85, pin.lat)) * Math.PI / 180);
    return { pin, x: (pin.lng + 180) / 360 * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
  });
  const parents = points.map((_, i) => i);
  const root = (i: number): number => { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; } return i; };
  const buckets = new Map<string, number[]>();
  for (const [i, p] of points.entries()) {
    const bx = Math.floor(p.x / 48), by = Math.floor(p.y / 48);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const j of buckets.get(`${bx + dx}:${by + dy}`) ?? []) {
        const q = points[j];
        if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= 48 ** 2) parents[root(i)] = root(j);
      }
    }
    const key = `${bx}:${by}`;
    buckets.set(key, [...(buckets.get(key) ?? []), i]);
  }
  const groups = new Map<number, CustomerMapPin[]>();
  points.forEach((p, i) => { const key = root(i); groups.set(key, [...(groups.get(key) ?? []), p.pin]); });
  return [...groups.values()].map(group => ({ pins: group, lat: group.reduce((sum, p) => sum + p.lat, 0) / group.length, lng: group.reduce((sum, p) => sum + p.lng, 0) / group.length }));
}
