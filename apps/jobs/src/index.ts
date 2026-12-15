// Daily job, run by GitHub Actions (.github/workflows/daily-reminders.yml).
// Planned steps (built in later phases):
//   1. find payments due soon
//   2. refresh forecast and monthly_summaries
//   3. send Web Push notifications
async function main() {
  console.log(`[jobs] daily job started at ${new Date().toISOString()}`);
  console.log("[jobs] nothing to do yet (placeholder)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
