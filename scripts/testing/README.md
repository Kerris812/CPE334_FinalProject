# Manual E2E cleanup fault probe

`e2e-cleanup-fault.spec.template` is an opt-in fault injection, outside Playwright's discovered test directory. It deliberately fails one test with an in-flight SQL-blocked join and dirty S queue/counter/limiter state, then verifies recovery in the next test and teardown after each worker. It is not a substitute for the 49-test suite and must not be added to ordinary CI discovery.

Run from repository root with the same local test prerequisites as the normal browser runner:

```bash
# Do not overwrite an existing test file.
test ! -e client/tests/e2e/isolation-fault-probe.spec.ts
cp scripts/testing/e2e-cleanup-fault.spec.template client/tests/e2e/isolation-fault-probe.spec.ts
CI=true TZ=UTC E2E_API_PORT=3301 E2E_WEB_PORT=5301 \
  npm --prefix client run test:e2e -- isolation-fault-probe.spec.ts
# Expected exit 1: ONLY the explicitly intentional fault fails; recovery passes.
# Inspect the output and afterAll checks before removing this copied probe.
rm client/tests/e2e/isolation-fault-probe.spec.ts
```

A failing cleanup assertion, timeout, additional failure or unexpected database residue is a failed probe, not an expected outcome. The real CI gate still requires all product tests to pass, with no retry/skip/continue-on-error workaround. This probe never uses production credentials or databases; the generated test database guards remain active.
