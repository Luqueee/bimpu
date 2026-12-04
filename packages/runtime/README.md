# @bimpu/runtime

Run owned local services inside a scoped environment. Start commands are direct executables. They must print `BIMPU_READY http://127.0.0.1:<port>` after binding a loopback listener. A configured HTTP check must pass before dependents start. Service URL references are resolved within each run.

Use a command that runs the server directly (or uses `exec` in a wrapper). The runtime owns direct child processes; it does not terminate arbitrary descendants or recover leaked processes after a host failure.
