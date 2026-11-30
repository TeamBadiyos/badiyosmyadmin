# Clean Solar — Customer and Expert App handoff

The Command Center and shared database now support Solar; the separate app screens are not in this repository.

## Customer App

- Add Clean Solar after Clean Auto in the Clean tab. Service key and booking capacity group: `solar`.
- Use `service_effective_state('solar', cityName)` for Live/Coming Soon and city availability, and `app_service_hours('solar', cityId)` for operating hours.
- Use `app_service_content('solar', cityId)` for the same hero/cards/options/details layout as Auto; display the returned `requirements` list. There is no separate Solar banner or campaign.
- System sizes: up to 3 kW, up to 5 kW, and above 5 kW. No add-ons.
- All offer, MRP and extra-kW prices are **net, exclusive of GST**. Add the GST returned by the quote on top at checkout, using the same GST rate and whole-rupee payable rounding as Clean Auto. Do not extract GST from the stored price or add GST twice. Initial Solar/Auto GST is 18%: ₹149 net quotes ₹176 payable after rounding; expert pay remains ₹104.30.
- Call `app_solar_quote(cityId, systemKw)` for every quote. The response includes the selected `price_option_id`, `solar_system_kw`, price, GST and rounded payable total. Above 5 kW uses the current 5-kW base plus the current extra-kW rate, including the appropriate offer switches.
- Allow scheduled booking only. Use the service's independent operating hours and 60-minute slot grid, with `app_fully_booked_slots('solar', cityId, from, to)` for availability. There is no Book Now or 30-minute option.
- Keep the existing booking/payment flow. Pass `solar_system_kw` with the quote-selected `price_option_id`, `service_category_id` below, `slot_type: 'scheduled'`, date and time. Wallet checkout already accepts it through `app_create_booking_wallet`.
- **Online Razorpay checkout:** update the separate Customer App's order-creation/payment-recovery code to quote and persist `solar_system_kw`. That source is not here. Never create a payment from the ₹59 extra-kW option alone; the legacy two-argument quote deliberately refuses that option.

## Expert App

- Add Solar to the existing category-based skill picker; canonical category ID: `dcbc05f7-495d-4bf7-8d2a-d5b21297b582`, slug `solar-cleaning`.
- Use existing skill approval, offer/claim, journey, OTP and completion flows. Solar is not gifting: normal booking proof/OTP rules remain.
- Display Solar bookings as Clean Solar, not Clean Home or Auto; retain existing RPC calls. Only approved Solar-skilled experts are offered/allowed to claim or receive a staff assignment.
- Earnings use the booking's frozen Solar percentage (initially 70% of net service price excluding GST), entirely to the expert. Area Partner share is zero. Later percentage/price edits affect new bookings, not historical earnings.

## Identifiers

| Item | ID |
|---|---|
| Service | `17966c34-1360-4d34-91ca-2a2b95baf841` |
| Up to 3 kW | `51f2c484-cb70-4bfa-8d09-d8574a8e3ae1` |
| Up to 5 kW | `51f2c484-cb70-4bfa-8d09-d8574a8e3ae2` |
| Above 5 kW | `51f2c484-cb70-4bfa-8d09-d8574a8e3ae3` |

Initial Latur state is Coming Soon. Change it to Live in Solar Settings after updating and verifying the Customer/Expert Apps. No real booking or payout was created to test this feature.