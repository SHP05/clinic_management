// tests/globalSetup.ts
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export default async function globalSetup(): Promise<void> {
  console.log('\n🔧 Running global test setup...');

  // Run Prisma migrations on test database
  try {
    await execAsync('npx prisma migrate deploy', {
      env: {
        ...process.env,
        DATABASE_URL: process.env['DATABASE_URL'] ?? 'postgresql://postgres:postgres@localhost:5432/vaidyadesk_test',
      },
    });
    console.log('✅ Test DB migrations applied');
  } catch (err) {
    console.warn('⚠️  Migration warning (may already be up to date):', (err as Error).message?.split('\n')[0]);
  }
}
