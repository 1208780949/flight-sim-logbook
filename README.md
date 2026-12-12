# Flight Sim Logbook v1.0

Static website hosted on GitHub Pages; Cloud Firestore holds private, authenticated per-user report snapshots. No backend server or build step is required.

## Try it locally

1. Extract this ZIP.
2. Open a terminal in the extracted project folder and run `python -m http.server 8000` (on Windows, `py -m http.server 8000` also works).
3. Open `http://localhost:8000` and click **Import report**. Choose the original `volanta_report_v17.html` (or a later compatible report). Import is local until you explicitly save to Firestore. Internet access is required for Plotly and its map topology.

Do not double-click index.html: JavaScript modules require an HTTP(S) origin.

## Configure Firebase

1. Go to https://console.firebase.google.com/ and create a project, or use a suitable existing project. Register a **Web** app in Project settings → General → Your apps. Firebase Hosting is not required.
2. Copy the web app's `firebaseConfig` values into `firebase-config.js`. Use the public web configuration, not an Admin SDK private key, service account JSON, or password. Web API keys identify your Firebase project; access is controlled by Authentication and Firestore rules.
3. Open Build → Authentication → Get started. Under Sign-in method, enable **Email/Password**. Under Users, add your own email/password account. The website has no registration form.
4. Under Authentication → Settings → Authorized domains, add your GitHub Pages hostname (e.g. `yourname.github.io`), and `localhost` for local testing if needed.
5. Open Build → Firestore Database → Create database. Use the default database, select your preferred region, and use production mode. Under Rules, publish the contents of `firestore.rules`. **If this is a shared existing Firebase project, merge these scoped rules into your existing rules rather than replacing unrelated rules.** Ensure no broad existing allow rule exposes the logbook paths.
6. Optional: exempt `reports.reportText` and `flights.route_lats`/`route_lons` from indexing to reduce index overhead. The app does not query these fields. Consider Firebase usage/budget monitoring.

## Publish to GitHub Pages

1. Create a GitHub repository, for example `flight-sim-logbook`. A public repository is sufficient because it contains only the website code and public Firebase web config. Do not add your Volanta reports or JSON backups to it.
2. Upload the contents of this project folder to the repository root (not the containing directory). Include `.nojekyll`.
3. In repository Settings → Pages, select **Deploy from a branch**, then `main` and `/(root)`, and save.
4. Open the site at `https://YOUR-USERNAME.github.io/flight-sim-logbook/` (replace the placeholder and repository name).
5. Click Sign in, then Import report, then Save to Firestore. On subsequent visits the latest saved report loads automatically, or select an older report from Saved reports.

Official references: https://firebase.google.com/docs/web/setup ; https://firebase.google.com/docs/auth/web/password-auth ; https://firebase.google.com/docs/firestore/security/rules-conditions ; https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Functionality

- Total completed flights, airborne/flight time, block time, airport visits, mapped flights and diversions.
- Aircraft ICAO, family and airline/GA tables; airport visits table; original diagnostics and sanity checks.
- Four side-by-side animated donut charts on wide screens; all positive-value categories retained, not grouped into Others. Hover any slice to see the category, amount and percentage. Use the complete statistics tables to see every category. Charts adapt to smaller screens.
- Great-circle map, chronology playback (5 flights/s default), pause, restart, show all and seek. The initial view displays all flights without auto-playing. Flights without coordinates still count in the statistics.
- Filters for dates, type, family, airline, airport and callsign; paginated flight log and CSV/JSON export.
- Repeat import of a newer complete report creates an independent report snapshot, not a concatenation of flights from overlapping exports. Identical normalized report content is identified by SHA-256 and is not saved twice. Each snapshot is independent; selecting it replaces the displayed dataset. This prevents double-counting across exports.
- Departure and actual arrival each count as a visit; a same-airport flight counts twice; blank airport codes are not counted. Diversions use the original actual-arrival endpoint and route.

## Database design

`users/{uid}/reports/{reportId}` stores metadata, report text, count, creation timestamp, and upload status. `users/{uid}/reports/{reportId}/flights/{flightId}` stores each completed flight with original route coordinates, identifiers, duration, category and endpoint metadata. Owner-only security rules deny unauthenticated access and access by other accounts. Writes use 200-document batches. Only reports marked ready are listed, and the loaded count is verified. Incomplete uploads may leave documents in Firestore; retrying the identical report uses the same ID. Old reports can be removed via recursive deletion in the Firebase console if desired (deleting a parent document alone does not delete its subcollection).

## Source limitations

The supplied v17 HTML embeds individual flight records with **block hours** but not per-flight airborne duration. The original report text supplies overall and group flight times; these are preserved exactly when applicable. A partial selection may not have a known flight time; a dash indicates missing, not zero. Individual flight times are not invented. The model also accepts optional `flight_seconds` or `flight_hours` if future Reader exports provide those fields. The attached report uses validation airport names and some missing coordinates; these are preserved, not corrected. Aircraft family labels are normalized to uppercase to match the original summary table.

This version is a report-import logbook, not a direct live Volanta integration, raw-export parser or manual flight editor. Use Volanta Reader to regenerate your full history and import the new HTML. No private report is included in this distribution. Local preview is in memory only; use JSON backup or Firestore for persistence.

## Tests

`node tests.mjs` runs a synthetic test. `node tests.mjs /path/to/volanta_report_v17.html` also runs regression checks against the supplied report: 1,260 flights, 1,178 mapped, 1 diversion, 2,518 visits, 2,848:57:42 block time and 2,506:52:41 flight time; every category's counts and totals and airport visits reconcile. This regression fixture is not included in the repository for privacy. Live Firebase access requires your own configuration and has not been verified here.
