import { PrismaClient, UserRole, ClinicType } from '@prisma/client';
import bcrypt from 'bcryptjs';
const { hash } = bcrypt;

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('🌱 Starting database seed...');

  // ── Subscription Plans ────────────────────────────────────────
  await prisma.subscriptionPlan.upsert({
    where: { name: 'village' },
    update: {},
    create: {
      name: 'village',
      displayName: 'Village / Taluka',
      description: 'For small clinics in villages and talukas',
      priceMonthly: 9900,   // ₹99
      priceYearly: 99900,   // ₹999
      trialDays: 30,
      maxPatients: 500,
      maxDoctors: 1,
      maxStaff: 2,
      maxStorageGb: 1,
      maxWhatsappMsgs: 50,
      sortOrder: 1,
      features: {
        patientManagement: true,
        appointments: true,
        prescriptions: true,
        basicInventory: false,
        advancedInventory: false,
        analytics: false,
        whatsapp: false,
        sms: false,
        multiDoctor: false,
        digitalRepertory: false,
        gstBilling: false,
        pdfExport: true,
        templateLibrary: false,
      },
    },
  });

  await prisma.subscriptionPlan.upsert({
    where: { name: 'tier3' },
    update: {},
    create: {
      name: 'tier3',
      displayName: 'Tier 3 / Small Town',
      description: 'For clinics in Tier 3 cities — most popular',
      priceMonthly: 24900,  // ₹249
      priceYearly: 249900,  // ₹2499
      trialDays: 30,
      maxPatients: -1,
      maxDoctors: 2,
      maxStaff: 5,
      maxStorageGb: 5,
      maxWhatsappMsgs: 200,
      sortOrder: 2,
      features: {
        patientManagement: true,
        appointments: true,
        prescriptions: true,
        basicInventory: true,
        advancedInventory: false,
        analytics: true,
        whatsapp: true,
        sms: false,
        multiDoctor: false,
        digitalRepertory: true,
        gstBilling: true,
        pdfExport: true,
        templateLibrary: true,
        followUpReminders: true,
        vitalTracking: true,
      },
    },
  });

  await prisma.subscriptionPlan.upsert({
    where: { name: 'tier2' },
    update: {},
    create: {
      name: 'tier2',
      displayName: 'Tier 2 / District Town',
      description: 'For multi-doctor clinics in Tier 2 cities',
      priceMonthly: 44900,  // ₹449
      priceYearly: 449900,  // ₹4499
      trialDays: 30,
      maxPatients: -1,
      maxDoctors: -1,
      maxStaff: -1,
      maxStorageGb: 20,
      maxWhatsappMsgs: 1000,
      sortOrder: 3,
      features: {
        patientManagement: true,
        appointments: true,
        prescriptions: true,
        basicInventory: true,
        advancedInventory: true,
        analytics: true,
        whatsapp: true,
        sms: true,
        multiDoctor: true,
        digitalRepertory: true,
        gstBilling: true,
        pdfExport: true,
        templateLibrary: true,
        followUpReminders: true,
        vitalTracking: true,
        staffManagement: true,
        abhaIntegration: true,
        prioritySupport: true,
      },
    },
  });

  console.log('✅ Subscription plans created');

  // ── Super Admin User ──────────────────────────────────────────
  const superAdminEmail = process.env['SUPER_ADMIN_EMAIL'] ?? 'admin@vaidyadesk.in';
  const superAdminPassword = process.env['SUPER_ADMIN_PASSWORD'] ?? 'SuperAdmin@123';

  const passwordHash = await hash(superAdminPassword, 12);

  // Super admin has no tenant (tenantId = null), which Prisma can't use in composite unique upsert
  const existingSuperAdmin = await prisma.user.findFirst({
    where: {
      email: superAdminEmail,
      tenantId: null,
      role: UserRole.SUPER_ADMIN,
    },
  });

  if (!existingSuperAdmin) {
    await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        firstName: 'Super',
        lastName: 'Admin',
        isEmailVerified: true,
        isActive: true,
      },
    });
  }

  console.log(`✅ Super admin created: ${superAdminEmail}`);

  // ── Demo Clinic (Tenant) ──────────────────────────────────────
  const demoClinicId = 'demo-clinic-001';
  const demoClinic = await prisma.tenant.upsert({
    where: { slug: 'suman-homeopathy' },
    update: {},
    create: {
      id: demoClinicId,
      name: 'Suman Homeopathy Clinic',
      slug: 'suman-homeopathy',
      type: ClinicType.HOMEOPATHY,
      phone: '9876543210',
      email: 'clinic@vaidyadesk.in',
      address: '123, Main Road, Near Bus Stand',
      city: 'Rajkot',
      state: 'Gujarat',
      pincode: '360001',
      country: 'India',
      isActive: true,
      isVerified: true,
      verifiedAt: new Date(),
      onboardedAt: new Date(),
      settings: {
        consultationFee: 200,
        followUpFee: 100,
        currency: 'INR',
        appointmentDuration: 15,
        workingDays: [1, 2, 3, 4, 5, 6], // Mon-Sat
        workingHours: { start: '09:00', end: '19:00' },
      },
    },
  });

  console.log(`✅ Demo clinic created: ${demoClinic.name}`);

  // ── Clinic Admin User ─────────────────────────────────────────
  const clinicAdminEmail = 'doctor@vaidyadesk.in';
  const clinicAdminPassword = 'Doctor@123';
  const clinicAdminHash = await hash(clinicAdminPassword, 12);

  const existingClinicAdmin = await prisma.user.findFirst({
    where: {
      email: clinicAdminEmail,
      tenantId: demoClinic.id,
    },
  });

  if (!existingClinicAdmin) {
    await prisma.user.create({
      data: {
        email: clinicAdminEmail,
        phone: '9876543210',
        passwordHash: clinicAdminHash,
        role: UserRole.CLINIC_ADMIN,
        firstName: 'Suman',
        lastName: 'Pankhaniya',
        qualification: 'BHMS',
        registrationNo: 'GUJ-HOM-12345',
        specialization: 'Homeopathy',
        experience: 5,
        bio: 'Experienced homeopathic practitioner specializing in chronic diseases.',
        isEmailVerified: true,
        isActive: true,
        tenantId: demoClinic.id,
      },
    });
  }

  console.log(`✅ Clinic admin created: ${clinicAdminEmail}`);

  // ── Trial Subscription for Demo Clinic ────────────────────────
  const tier3Plan = await prisma.subscriptionPlan.findUnique({
    where: { name: 'tier3' },
  });

  if (tier3Plan) {
    const existingSub = await prisma.subscription.findFirst({
      where: { tenantId: demoClinic.id },
    });

    if (!existingSub) {
      const now = new Date();
      const trialEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days

      await prisma.subscription.create({
        data: {
          tenantId: demoClinic.id,
          planId: tier3Plan.id,
          status: 'TRIAL',
          startDate: now,
          endDate: trialEnd,
          trialEndsAt: trialEnd,
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
          autoRenew: true,
        },
      });
    }
  }

  console.log('✅ Trial subscription created for demo clinic');


  // ── Repertory Chapters ────────────────────────────────────────
  const chapters = [
    { name: 'MIND', displayName: 'Mind', sortOrder: 1 },
    { name: 'HEAD', displayName: 'Head', sortOrder: 2 },
    { name: 'EYE', displayName: 'Eye', sortOrder: 3 },
    { name: 'EAR', displayName: 'Ear', sortOrder: 4 },
    { name: 'NOSE', displayName: 'Nose', sortOrder: 5 },
    { name: 'FACE', displayName: 'Face', sortOrder: 6 },
    { name: 'MOUTH', displayName: 'Mouth', sortOrder: 7 },
    { name: 'THROAT', displayName: 'Throat', sortOrder: 8 },
    { name: 'STOMACH', displayName: 'Stomach', sortOrder: 9 },
    { name: 'ABDOMEN', displayName: 'Abdomen', sortOrder: 10 },
    { name: 'RECTUM', displayName: 'Rectum', sortOrder: 11 },
    { name: 'STOOL', displayName: 'Stool', sortOrder: 12 },
    { name: 'BLADDER', displayName: 'Bladder', sortOrder: 13 },
    { name: 'KIDNEYS', displayName: 'Kidneys', sortOrder: 14 },
    { name: 'URINE', displayName: 'Urine', sortOrder: 15 },
    { name: 'GENITALIA_MALE', displayName: 'Genitalia (Male)', sortOrder: 16 },
    { name: 'GENITALIA_FEMALE', displayName: 'Genitalia (Female)', sortOrder: 17 },
    { name: 'RESPIRATION', displayName: 'Respiration', sortOrder: 18 },
    { name: 'COUGH', displayName: 'Cough', sortOrder: 19 },
    { name: 'EXPECTORATION', displayName: 'Expectoration', sortOrder: 20 },
    { name: 'CHEST', displayName: 'Chest', sortOrder: 21 },
    { name: 'BACK', displayName: 'Back', sortOrder: 22 },
    { name: 'EXTREMITIES', displayName: 'Extremities', sortOrder: 23 },
    { name: 'SLEEP', displayName: 'Sleep', sortOrder: 24 },
    { name: 'DREAMS', displayName: 'Dreams', sortOrder: 25 },
    { name: 'CHILL', displayName: 'Chill', sortOrder: 26 },
    { name: 'FEVER', displayName: 'Fever', sortOrder: 27 },
    { name: 'PERSPIRATION', displayName: 'Perspiration', sortOrder: 28 },
    { name: 'SKIN', displayName: 'Skin', sortOrder: 29 },
    { name: 'GENERALS', displayName: 'Generals', sortOrder: 30 },
  ];

  for (const chapter of chapters) {
    await prisma.repertoryChapter.upsert({
      where: { name: chapter.name },
      update: {},
      create: chapter,
    });
  }

  console.log('✅ Repertory chapters created');

  // ── Core Homeopathic Medicines ────────────────────────────────
  const medicines = [
    { name: 'Nux Vomica', abbreviation: 'NUX-V', keynotes: ['Irritable', 'Chilly', 'Overindulgence', 'Digestive disorders'] },
    { name: 'Arsenicum Album', abbreviation: 'ARS', keynotes: ['Anxiety', 'Restlessness', 'Burning', 'Midnight aggravation'] },
    { name: 'Sulphur', abbreviation: 'SULPH', keynotes: ['Burning', 'Itching', 'Lazy', 'Philosophical'] },
    { name: 'Pulsatilla', abbreviation: 'PULS', keynotes: ['Weepy', 'Changeable', 'Worse heat', 'Thirstless'] },
    { name: 'Lycopodium', abbreviation: 'LYC', keynotes: ['Cowardly', '4-8pm aggravation', 'Liver affections', 'Flatulence'] },
    { name: 'Calcarea Carbonica', abbreviation: 'CALC', keynotes: ['Chilly', 'Fat', 'Flabby', 'Perspiration on head'] },
    { name: 'Belladonna', abbreviation: 'BELL', keynotes: ['Sudden onset', 'Redness', 'Fever', 'Throbbing'] },
    { name: 'Aconite', abbreviation: 'ACON', keynotes: ['Sudden onset', 'Fear of death', 'Cold wind', 'Restlessness'] },
    { name: 'Apis Mellifica', abbreviation: 'APIS', keynotes: ['Stinging', 'Burning', 'Edema', 'Worse heat'] },
    { name: 'Bryonia', abbreviation: 'BRY', keynotes: ['Dryness', 'Worse motion', 'Better rest', 'Irritable'] },
    { name: 'Rhus Toxicodendron', abbreviation: 'RHUS-T', keynotes: ['Restlessness', 'Better motion', 'Joint pains', 'Stiffness'] },
    { name: 'Phosphorus', abbreviation: 'PHOS', keynotes: ['Sensitive', 'Haemorrhagic', 'Tall thin', 'Fears'] },
    { name: 'Sepia', abbreviation: 'SEP', keynotes: ['Indifference', 'Pelvic weakness', 'Worse consolation', 'Yellowish'] },
    { name: 'Natrum Muriaticum', abbreviation: 'NAT-M', keynotes: ['Grief', 'Craves salt', 'Worse consolation', 'Headache'] },
    { name: 'Ignatia', abbreviation: 'IGN', keynotes: ['Grief', 'Contradictory symptoms', 'Hysterical', 'Sighing'] },
    { name: 'Gelsemium', abbreviation: 'GELS', keynotes: ['Weakness', 'Trembling', 'Anticipation anxiety', 'Drooping eyelids'] },
    { name: 'Mercurius Solubilis', abbreviation: 'MERC', keynotes: ['Offensive', 'Sweating', 'Ulcerations', 'Night aggravation'] },
    { name: 'Hepar Sulphuris', abbreviation: 'HEP', keynotes: ['Hypersensitive', 'Offensive', 'Suppuration', 'Chilly'] },
    { name: 'Silicea', abbreviation: 'SIL', keynotes: ['Lack of grit', 'Sweaty feet', 'Suppuration', 'Slow healing'] },
    { name: 'Lachesis', abbreviation: 'LACH', keynotes: ['Left-sided', 'Worse sleep', 'Loquacious', 'Constriction'] },
    { name: 'Carbo Vegetabilis', abbreviation: 'CARB-V', keynotes: ['Weakness', 'Flatulence', 'Coldness', 'Desire air'] },
    { name: 'China Officinalis', abbreviation: 'CHIN', keynotes: ['Weakness from fluid loss', 'Periodicity', 'Bloating'] },
    { name: 'Colocynthis', abbreviation: 'COLOC', keynotes: ['Cramp-like pains', 'Better pressure', 'Better bending double'] },
    { name: 'Drosera', abbreviation: 'DROS', keynotes: ['Whooping cough', 'Violent cough', 'Spasmodic cough'] },
    { name: 'Euphrasia', abbreviation: 'EUPH', keynotes: ['Eye affections', 'Burning tears', 'Photophobia'] },
  ];

  for (const med of medicines) {
    await prisma.medicineCatalog.upsert({
      where: { id: `seed-${med.abbreviation}` },
      update: {},
      create: {
        id: `seed-${med.abbreviation}`,
        name: med.name,
        abbreviation: med.abbreviation,
        category: 'HOMEOPATHIC_REMEDY',
        kingdom: 'PLANT',
        keynotes: med.keynotes,
        availablePotencies: ['6C', '30C', '200C', '1M', '10M', 'Q'],
        manufacturers: ['SBL', 'Schwabe', 'Hahnemann'],
      },
    });
  }

  console.log('✅ Core medicine catalog seeded');
  console.log('\n🎉 Database seed completed successfully!');
  console.log(`\nSuper Admin Login:`);
  console.log(`  Email:    ${superAdminEmail}`);
  console.log(`  Password: ${superAdminPassword}`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
