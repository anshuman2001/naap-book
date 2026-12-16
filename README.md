# Naap Book – tailor measurement app

A phone app (PWA) that replaces the tailor's measurement notebook.
Works on Android and iPhone, works offline, and keeps **all data on the phone** (no cloud, no cost).

## Daily flow
Customer aaya → search / New customer → **Naya order** → add each kapda (Shirt, Pant…):
naap (last naap fills itself), **Tag / Article no.**, **Rang / Pattern**, photo, **Qty × Rate** →
order shows Total → **Advance lo** → set Delivery date → **Slip banao & WhatsApp karo** (one image with every kapda, its photo and the totals) →
later **Payment lo** / **Pickup ho gaya**.

## Features
- **Kaam ki stage** per order: Naya → Cutting → Silai → Ready. On Ready, one tap opens WhatsApp with a
  "kapde taiyaar hain, baaki ₹X" message (you press Send).
- **Home list**: late, aaj, kal ki delivery and aaj/kal ka trial. **Trial / fitting date** per order (on slip too).
- **Ladies kapde**: Blouse, Suit/Kameez, Salwar/Bottom, Lehenga, Gown/Frock.
- **Apna kapda / field** (Settings → Kapde aur naap): change any garment's fields, add new fields, make new garments.
- **Karigar**: assign each kapda to a karigar with mazdoori per piece; earned once the order is Ready/Delivered;
  record payments; see baaki.
- **Hisaab** (per month): aamdani from customers, kharcha, karigar payments, bachat, roz ki aamdani.
- **Voice note** per order (silai ki baat), deleted after 30 days like cloth photos.
- **Purani copy ke page**: photos of old notebook pages per customer, kept forever and backed up.
- **Male / Female**: set on the customer; only that side's kapde show (a "Sab kapde" chip shows all).
- **Karigar link**: "Karigar ko kaam bhejo" sends a WhatsApp link (`#/job?d=…`, data inside the link, no server). It opens the job (naap, tag, rang, mazdoori) on the karigar's phone under "Mera kaam". Each stage tap sends a `#/upd?d=…` link back; opening it updates the order. On iPhone, paste the link in Karigar → "Update paste karo".
- **PIN lock** (Settings → PIN lock): a 4-digit PIN asked on open and after the app was in the background
  (Turant / 1 / 5 / 15 min). Only a salted SHA-256 hash is stored, on the phone; the PIN is never in backups.
  A forgotten PIN cannot be recovered: clear the site data and restore a backup.
- Add a customer with **name + mobile**. Search by either one (instant).
- Record naap for: Shirt, Pant, Kurta, Pajama, Coat/Suit, Safari, Nehru Jacket, Sherwani, Other.
  Usual fields (length, chest, waist, seat, shoulder, sleeve, collar, cuff, armhole, thigh, knee, mohri…),
  extra custom fields, fit/style options, notes and date.
- Every naap is kept with its date: full history per customer, "latest" card per garment,
  and the change from the previous naap (e.g. Chest 41 **+½**).
- "Pichla naap bharo" and "Isse copy karke naya naap": quick repeat orders.
- Cloth photo (up to 3 per naap) so the fabric can be recognised. Photos are **deleted automatically after 30 days** (naap and history stay forever).
- Order / bill no., delivery date (kab lene aayein), total amount and advance on each naap.
- **Payment lo** (full or partial, each with date) and **Pickup ho gaya** (can take the balance at pickup). Status: Paid / Partially paid / Baaki ₹X.
- **Orders** screen (from the tiles on Home): Dene baaki (late ones marked), Paise baaki, Ho gaye.
- **Slip as an image** (shop name, customer, naap, order details, cloth photo) → Share to WhatsApp, or Save. A plain text WhatsApp slip is also there.
- Backup file (share to WhatsApp/Drive) and Restore (merge; nothing is deleted).
- Inch (shown as ¼ ½ ¾) or cm.

## Files
| File | What |
|---|---|
| `index.html` | page shell |
| `app.js` | all logic (IndexedDB storage, screens) |
| `app.css` | styles |
| `sw.js` | offline cache (service worker) |
| `manifest.webmanifest`, `icon*.svg` | install as app |

No build step. Any static hosting with **https** works.

## Deploy free on GitHub Pages (no Git needed)
1. On github.com create a new repository, e.g. `naap-book` (Public; Pages on a private repo needs a paid plan). Data is NOT in the code, so public is safe.
2. "uploading an existing file" → drag all files of this folder (not the folder itself) → Commit.
3. Repo → Settings → Pages → Source: *Deploy from a branch*, Branch: `main` / root → Save.
4. After ~1 minute the app is at `https://<username>.github.io/naap-book/`.

(Other free options: Netlify Drop – drag the folder on app.netlify.com/drop; or Firebase Hosting.)

## Install on the phone
- **Android (Chrome):** open the link → menu ⋮ → *Install app* / *Add to Home screen*.
- **iPhone (Safari):** open the link → Share → *Add to Home Screen*. Open it from the home-screen icon (data is kept safely there).
- Open it once with internet; after that it works without internet.

## Important: data safety
Data is only on that phone. If the phone is lost or the app/site data is cleared, it is gone.
Use **Settings → Backup bhejo** once a week (send the file to yourself on WhatsApp or Drive).
On a new phone: install the app → Settings → Restore → pick the file.
Each phone has its own data (two phones do not sync).

## Updating the app
Upload the changed files to the same repo. In `sw.js` bump `CACHE = 'naapbook-v2'` so phones pick up the new version on next open (with internet).
