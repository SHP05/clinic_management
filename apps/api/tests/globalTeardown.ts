// tests/globalTeardown.ts
export default async function globalTeardown(): Promise<void> {
  console.log('\n🧹 Global test teardown complete');
}
