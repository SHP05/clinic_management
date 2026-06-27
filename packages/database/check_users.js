const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany();
  console.log('Users:', users);
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
INSERT INTO users(
    id,
    email,
    "passwordHash",
    role,
    "firstName",
    "lastName",
    "isEmailVerified",
    "isActive",
    "createdAt",
    "updatedAt",
    "loginCount",
    "failedLoginCount",
    "twoFactorEnabled"
  ) VALUES(
    'cuid-super-admin-123',
    'admin@vaidyadesk.in',
    '$2a$12$K896X6uQ/T.d4K1nUvV0Pevx7N2B2G0XpI1YvIe8l8O0BqP5P/tB.', --Bcrypt hash for 'SuperAdmin@123'
  'SUPER_ADMIN',
  'Super',
  'Admin',
  true,
  true,
  NOW(),
  NOW(),
  0,
  0,
  false
);
