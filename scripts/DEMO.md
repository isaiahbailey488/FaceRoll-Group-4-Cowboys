# Demo connection options

For a new instructor computer, first complete the [Windows recognition setup](../Documentation/Technical/Recognition-Setup-Windows.md), including Python dependencies, Docker Desktop, Java, the Firebase CLI, and the HERE map key. This guide covers the phone connection for the standard same-Wi-Fi HTTPS LAN setup.

Run `npm.cmd run demo` from the repository root in a terminal and select **HTTPS LAN** (Enter or `1`). This detects the laptop's Wi-Fi address. Recognition uses HTTPS 5055, Auth HTTPS 9449, Firestore HTTPS 8443, and Metro HTTPS/WSS 8081. The phone must trust the LAN CA.

> **Note:** Tailscale is a VPN tool that creates a private, encrypted network between devices. We used it during campus testing and demonstrations to work around school Wi-Fi restrictions that blocked communication between the phone and instructor computer. It is optional for the standard same-Wi-Fi setup.

Skip the prompt with `npm.cmd run demo -- --local` (`npm.cmd run demo:lan`).
The old public `--expo-tunnel` option is rejected.
Noninteractive runs and `npm.cmd run demo:check` default to HTTPS LAN. The check
validates tools, the Python environment, Docker availability, and TLS configuration.
It can generate or refresh a server certificate using the existing mkcert CA. It
does not start services, check occupied ports, verify the HERE key, or verify phone
trust. Keep Docker Desktop running even when using `demo:check`.

The launcher reads optional overrides from the root `.env.demo` file and then
applies environment variables from the current terminal, which take precedence.
The file is optional; `.env.demo.example` documents common overrides. Preserve an
existing configuration rather than copying the example over it. The HERE key is
read separately from the dashboard's `.env` file or the `HERE_API_KEY` environment
variable.

## Addresses and Ports

Replace `<computer-IP>` with the private Wi-Fi IPv4 address selected by the
launcher. `localhost` on a phone refers to the phone rather than the computer.

| Service | Address used in LAN mode |
|---|---|
| Recognition API | `https://<computer-IP>:5055` |
| Firebase Authentication for the phone | `https://<computer-IP>:9449` |
| Firestore for the phone | `https://<computer-IP>:8443` |
| Expo Go / Metro | `exps://<computer-IP>:8081` (HTTPS/WSS transport) |
| Instructor dashboard | Local URL printed by the launcher, normally `http://127.0.0.1:5001` |
| Recognition bridge | `http://127.0.0.1:8765` on the instructor computer |

Raw Firebase Auth and Firestore emulators bind to `127.0.0.1` on ports 9099 and
8080. The HTTPS gateway makes them available to the phone on 9449 and 8443. The
launcher also uses the emulator hub on 4400; it prints the Emulator UI address.

The mobile check-in screen uses the combined backend request. After updating,
restart the launcher so the current Firestore rules load: students can read
their attendance but cannot create, update or delete it directly. Instructor
camera/manual/default attendance remains available for owned courses. Both
rule files enforce the same policy; production requires an explicit rules
deployment. See [check-in enforcement](../README.md#verified-attendance-check-in).

Run the isolated combined HTTPS check with `npm run test:step6`; it uses synthetic
data without touching this demo's saved records. Follow the [check-in validation
checklist](../README.md#check-in-validation) for the physical checks. Automated
success does not verify the phone's GPS, native trust or camera/location indicators.

## HTTPS LAN certificate setup

1. Install mkcert using its [Windows instructions](https://github.com/FiloSottile/mkcert#windows).
   Complete the one-time setup on the instructor computer before running the launcher:

   ```powershell
   mkcert -install
   mkcert -CAROOT
   ```

   The launcher reuses a valid
   certificate, or generates a certificate for the detected Wi-Fi IP plus
   localhost using the existing mkcert CA. It does not reinstall a CA.
2. Find the public CA certificate using `mkcert -CAROOT`. Transfer **rootCA.pem**
   to the phone using a trusted method. Never transfer rootCA-key.pem, the server
   private key or the embedding key. Use `.env.demo` overrides in
   `.env.demo.example` if certificate paths differ. FACEROLL_TLS_CA may point to
   the public CA certificate; otherwise the launcher discovers it via mkcert.
3. On iOS, install the CA profile, then enable full trust in Settings > General >
   About > Certificate Trust Settings. Restart Expo Go after changing trust.
   On Android, certificate trust also depends on the native client's network
   security configuration: installing a user CA is not sufficient for every
   Expo Go build. Check that the installed client supports your local CA. A
   custom development build needs its own trust and launch configuration; the
   current launcher explicitly selects Expo Go with `--go`. Do not disable TLS
   validation to get past a certificate error.
4. Connect both devices to the same Wi-Fi. Allow inbound TCP 5055, 9449, 8443 and
   8081 from the phone through Windows Firewall. The launcher does not change
   firewall rules. Campus Wi-Fi may isolate devices; use a private hotspot or
   an approved network with device-to-device access if they cannot reach each other.
5. Run `npm run demo -- --local`. On the phone, check
   `https://<laptop-Wi-Fi-IP>:5055/health` with no certificate warning. Then scan
   the launcher's **HTTPS LAN QR** (`exps://...:8081`) in Expo Go. Expo's built-in
   native QR is suppressed because it still assumes `exp://`/HTTP. Ignore a
   legacy exp:// text address printed by Expo. Confirm login and check-in on the
   actual phone; browser trust alone does not establish native app trust.

Changing Wi-Fi addresses regenerates only the server certificate, using the same
CA. You do not need to reinstall that CA on the phone. A changed CA does require
updating phone trust. `npm run test:lan:https` verifies a real Metro HTTPS
manifest, Android bundle and WSS connection using disposable certificates; it
does not install certificates or replace a physical-phone rehearsal.

## Verify Phone-to-Computer Communication

1. Keep the launcher running and open the printed dashboard URL on the computer.
2. On the phone, open `https://<computer-IP>:5055/health`. A successful browser
   check establishes basic reachability and browser trust, not Expo Go trust.
3. Scan the launcher's HTTPS LAN QR and confirm that Expo Go loads the app.
4. Register or sign in to a local account and confirm course/session data loads.
   Loading the app alone does not prove that Auth and Firestore are reachable.
5. Join a course using its separate course-invitation QR, then test an active
   session with location-only check-in. Test enrollment and face-plus-location
   check-in separately when facial recognition is enabled.
6. Confirm the accepted attendance appears both in Recent Activity and on the
   dashboard. This exercises the API, Firebase, and app together.

If network detection picks the wrong adapter, set `FACEROLL_DEMO_HOST` in
`.env.demo` to the computer's actual reachable private IPv4 address, then restart
the launcher. An address change may require a new server certificate, which the
launcher generates using the same mkcert CA. Keep the computer awake during use.

## Location Diagnostics

For rejected location checks, optionally set `FACEROLL_LOCATION_DIAGNOSTICS=1`
in `.env.demo` and restart the launcher. The API terminal then prints
`faceroll_location_diagnostic` for the next rejected attempt: estimated distance
from the active zone's pin, reported GPS accuracy, allowed radius, distance beyond
the boundary, and the radius that would contain the full accuracy estimate.
`face_check=passed` means facial matching completed; `not_used_opt_out` means the
location-only path. These are estimated measurements, not a precise physical
distance. Diagnostics do not change the 1–15 m policy, save GPS coordinates or
add measurements to the student response. They run only in explicitly enabled
demo mode with both Firebase emulators configured. Disable the setting after
testing; previous requests cannot be measured retroactively.

## Shutdown and Saved Data

End the classroom session, then press `Ctrl+C` once in the launcher terminal.
Wait for emulator export and service shutdown to complete. The launcher imports
the previous successful export on the next run. A forced close, crash, or failed
export can lose changes since the last successful save. The default data and key
locations are listed in the [Windows setup guide](../Documentation/Technical/Recognition-Setup-Windows.md#enrollment-storage).

Internet access is needed for dependency/model downloads, HERE Maps, and other
external services. Campus Wi-Fi may isolate devices; use an approved private
network or hotspot when preparing the standard LAN demonstration.

## Platform References

- [mkcert installation and mobile certificate trust](https://github.com/FiloSottile/mkcert)
- [Apple: trust manually installed certificate profiles](https://support.apple.com/en-us/102390)
- [Android: network security configuration and user-added CAs](https://developer.android.com/privacy-and-security/security-config)
- [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)

Expo references: [local HTTPS](https://docs.expo.dev/guides/local-https-development/),
[Expo Go secure links](https://docs.expo.dev/linking/into-your-app/).
