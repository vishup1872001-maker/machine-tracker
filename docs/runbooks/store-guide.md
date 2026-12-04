# Store guide — stock on the phone

For store staff. Everything is done from your phone on the factory Wi-Fi. Log in with your username and PIN.

## The golden rules

1. **Nothing leaves the store without being entered** — choose the machine and **who took it**.
2. Stock is counted in the material's **stock unit** (m, kg, pcs…). Receipts can be typed in the purchase unit (roll, drum, box…) — the app converts.
3. If the phone and the bin disagree, **count the bin** and give the reason. Never "fix" stock any other way.

## Open a material

- Tap **📷 Scan QR code** and point at the bin sticker, **or**
- Tap **📦 Stock**, search by part no., name or bin.

You'll see the part, its bin, and **On hand**, e.g. `287.5 m (= 2.875 roll)`.

## Receive goods

1. Open the material → **Receive**.
2. Type the quantity and pick the unit — e.g. `3` **roll** (the app records 300 m).
3. Optional: supplier and invoice / challan no.
4. Tap **Receive**. The green line confirms: `Done: +300 m received.`

Whole-number items (pcs, sheets…) must be received in whole numbers of their own unit or in exact packs (box of 10). If the app says it "doesn't make whole sheets", receive in sheets instead.

## Issue to a machine

1. Open the material → **Issue**.
2. Quantity (in the stock unit), **Machine**, and **Taken by** (the person carrying it away).
3. Tap **Issue**. `Done: −12.5 m to M200-0001, taken by Ramesh.`

The app will not issue more than is in stock — it tells you how much there is.

## Return from a machine

**Return** → quantity, machine (only machines holding this material are listed), **Returned by** → **Return**. You can't return more than was issued to that machine.

## Count a bin

**Count** → type what you counted → **Save count**. If it differs from the phone, write the reason (e.g. "offcut thrown away"). Counting an empty bin as `0` is fine.

## Scrap

**Scrap** → quantity and reason (required), who reported it (optional) → **Scrap**.

## Build in-house units (e.g. base frames)

In-house units like **BF-200 Base frame** are built in two steps so the stock is always right:

1. **Start:** open the frame (scan its bin or **Stock** → BF-200) → **Start build** → how many, and who builds it → **Start build**.
   All the steel, plates and bolts for that many frames leave the store at once. If anything is short, nothing is taken and the phone lists exactly what is missing (e.g. `CH-100: need 28 m, have 10 m`).
2. **Finish:** open the build (**🔧 Open builds** on the home screen) → **Finish** → how many are done.
   They go into stock. To fit one straight onto a machine, pick the machine and who took it — it's issued in the same step.

Leftover material goes back with **Return leftover** on the build page. A build can't be "reversed" — return leftovers, or ask the owner to cancel it.

## Mistakes

You cannot edit or delete an entry. Tell the owner — they can **Reverse** it from the office with a reason; both entries stay in the history.

## Who to add as a person

Anyone who might take or return material, even without a phone login, should be in **Settings → People** (owner). Switched-off people stay in old history but can't be picked.
