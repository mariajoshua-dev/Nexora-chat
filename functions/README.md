# Nexora AI backend

The `nexoraAI` callable Cloud Function sends only the prompt typed after `@AI` to OpenAI. It does not send chat history. The OpenAI key stays in Firebase Secret Manager and is never shipped to the browser.

## Deploy

1. Install the Firebase CLI and authenticate with an account that can deploy functions to `nexora-f593d`.
2. Set the provider key as a Firebase secret (the CLI prompts for the value):

   ```powershell
   firebase functions:secrets:set OPENAI_API_KEY --project nexora-f593d
   ```

3. Install dependencies and deploy the callable:

   ```powershell
   npm --prefix functions install
   firebase deploy --only functions:nexoraAI --project nexora-f593d
   ```

Cloud Functions deployment requires the project to have billing enabled. Keep the key in Secret Manager; do not put it in `index.html` or a committed environment file. Optionally set `OPENAI_MODEL` as a non-secret function environment variable; the default is `gpt-4o-mini`.

The endpoint requires Firebase Authentication, accepts prompts up to 4,000 characters, and limits each user to 10 requests per minute. Requests that exceed the limit receive a retryable error. The client function uses the `us-central1` region.
