# Checkout pilot

The fixture runs an Express orders service and a Fiber billing service on isolated loopback ports. An order is accepted only after billing creates its invoice; the generated clients read the actual billing state. Billing keeps its records in memory for the lifetime of the process. This demonstrates the pilot, not adoption by Kena services.

Run the checkout test from the Bimpu workspace after building its CLI and packages:

```sh
bunx vitest run tests/projects/checkout/checkout.test.ts
```

The test builds the Go discovery helper and billing service with `-mod=readonly`, copies the `.txt` fixtures into a temporary project, then runs `bimpu test checkout` twice. It checks that the cold run launches the real helper and the warm run neither launches it again nor rewrites the generated clients. Both runs start fresh services and exercise the real HTTP calls.

To run the project manually, copy the `.txt` files without the suffix and the `billing/` directory from `services/` into a directory inside the workspace. Build `packages/discovery-go/analyzer/cmd/bimpu-go-discovery` and the copied `billing` directory to absolute executable paths with `go build -mod=readonly -o <absolute-path>`, set `BIMPU_ANALYZER` and `BILLING_BINARY` to those paths, then run `bimpu test checkout` in that directory. `bimpu generate checkout` prepares the generated fixture types without starting services.
Set `BIMPU_PILOT_ANALYZER` to an absolute path to a packaged helper to exercise that executable instead of building the helper locally. The launch-counting wrapper still invokes the real helper.
