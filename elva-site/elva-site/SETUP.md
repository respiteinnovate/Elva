# Elva Body Map: sign-up and payment setup

What this is: your Body Map page plus a small backend on Netlify. People sign up with an email and password (Google is optional), pay $29 once on Stripe's own page, and their maps are saved to their account. Passwords are stored only as salted hashes, and card details never touch your site.

Do everything in **test mode** first. Nobody is charged until you switch to live keys at the end.

## 1. Put the project on Netlify
1. Create a free account at netlify.com.
2. Upload this folder to a private GitHub repo (suggested name `elva-body-map`), then in Netlify choose **Add new site, Import from Git** and pick it. Leave the build command empty. Publish directory `public` and functions folder are already set in `netlify.toml`.
3. Note your site address (for example `https://elva-bodymap.netlify.app`). This is your **SITE_URL**. Use it exactly, with no trailing slash. Later you can attach your own domain and update SITE_URL and the Google and Stripe settings below.

## 2. Stripe (payments)
1. Create an account at stripe.com. Stay in **Test mode** (switch at the top of the dashboard).
2. Developers > API keys: copy the **Secret key** (starts `sk_test_`). This is `STRIPE_SECRET_KEY`.
3. Developers > Webhooks > Add endpoint:
   - URL: `SITE_URL/api/stripe/webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`
   - Copy the **Signing secret** (starts `whsec_`). This is `STRIPE_WEBHOOK_SECRET`.
4. Nothing else to create: the $29 price is built into the code. (Optional: if you create a Product with a $29 one-time price, put its id in `STRIPE_PRICE_ID`.)

## 3. Google sign-in
1. Go to console.cloud.google.com, create a project, then **APIs & Services > OAuth consent screen**: External, app name Elva, your email, save.
2. **Credentials > Create credentials > OAuth client ID > Web application**.
3. Authorized redirect URI: `SITE_URL/api/auth/google/callback`
4. Copy the Client ID (`GOOGLE_CLIENT_ID`) and Client secret (`GOOGLE_CLIENT_SECRET`).
5. While the consent screen is in "Testing", only test users you add can sign in. Press **Publish app** when ready for the public (basic email sign-in needs no Google review).

## 4. Email for sign-in links
1. Create an account at resend.com. Add and verify your sending domain (it gives you DNS records to paste at your domain host). For a first test you can use `onboarding@resend.dev`, but it only delivers to your own address.
2. Create an API key: `RESEND_API_KEY`.
3. `MAIL_FROM`, for example `Elva <hello@yourdomain.com>`.

## 5. Netlify settings
Site configuration > Environment variables. Add:

| Name | Value |
|---|---|
| SITE_URL | your site address |
| SESSION_SECRET | any random 40+ characters (a password generator is fine) |
| RESEND_API_KEY | optional: only if you add email-link sign-in later (not used by the app now) |
| MAIL_FROM | optional, same as above |
| GOOGLE_CLIENT_ID | from step 3 |
| GOOGLE_CLIENT_SECRET | from step 3 |
| STRIPE_SECRET_KEY | from step 2 |
| STRIPE_WEBHOOK_SECRET | from step 2 |

Then **Deploys > Trigger deploy**.

## 6. Test it end to end
1. Open your site, build a map until the first line appears, and the paywall opens.
2. Create an account with an email and password.
3. Pay with Stripe's test card `4242 4242 4242 4242`, any future date, any CVC.
4. You return to the app unlocked; the map appears under **My maps** where you can rename it or start a new one.
5. Check Stripe > Payments for the test payment and Webhooks for a green 200.
6. Sign in from a different browser to see your saved maps. (The Google button shows only once you set the two Google variables; to hide it, set `google: false` in `public/elva-backend.js`.)

## 7. Go live
Turn off Test mode in Stripe, create live keys and a new live webhook (same URL and events), swap `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Netlify, redeploy, and make one real $29 purchase yourself (you can refund it).

## Updating the Body Map later
Rebuild `body-map.html` as usual, then run `node scripts/make-index.mjs path/to/body-map.html` and commit `public/app/index.html`.

## Notes
- Members and maps are stored in Netlify Blobs (built in, nothing to set up).
- Refunds: refund in Stripe, then set the person's member flag off (ask a developer; there is no admin screen yet).
- Run `npm install && npm test` to run the 11 backend tests.

## Sign-in methods
People sign up with an email and a password (8+ characters) or with Google. Passwords are stored only as salted hashes, and 8 wrong guesses lock an address for 15 minutes. There is no password-reset email, because that needs an email service: someone who forgets their password can use Google sign-in with the same address only if they originally joined with Google. Add email-link or reset later if you want it.
