export type CustomerMapPin = { id: string; lat: number; lng: number; full_name: string | null; phone: string | null; booking_count: number };
export type CustomerPinCluster = { lat: number; lng: number; pins: CustomerMapPin[] };
export const CUSTOMER_PIN_COLOUR = "#4338CA"; // Indigo, distinct from existing blue zone-edit and red/green job markers.
export const CUSTOMERS_DEFAULT_ON = true;

/** Screen-space proximity; zooming expands distances and separates groups. */
export function clusterCustomerPins(pins: readonly CustomerMapPin[], zoom: number): CustomerPinCluster[] {
  const scale = 256 * 2 ** zoom;
  const buckets = new Map<string, CustomerPinCluster>();
  for (const pin of pins) {
    if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng) || Math.abs(pin.lat) > 90 || Math.abs(pin.lng) > 180) continue;
    const sin = Math.sin(Math.max(-85, Math.min(85, pin.lat)) * Math.PI / 180);
    const x = (pin.lng + 180) / 360 * scale;
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
    const key = `${Math.floor(x / 48)}:${Math.floor(y / 48)}`;
    const cluster = buckets.get(key);
    if (cluster) cluster.pins.push(pin);
    else buckets.set(key, { lat: pin.lat, lng: pin.lng, pins: [pin] });
  }
  return [...buckets.values()].map(c => ({ ...c, lat: c.pins.reduce((sum, p) => sum + p.lat, 0) / c.pins.length, lng: c.pins.reduce((sum, p) => sum + p.lng, 0) / c.pins.length }));
}
