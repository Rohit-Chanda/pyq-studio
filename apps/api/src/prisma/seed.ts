import { RoleName } from '@prisma/client';
import bcrypt from 'bcryptjs';
import '../config/env';
import { prisma } from '../config/prisma';

async function main() {
  console.log('Seeding PYQ Studio database...');

  const adminRole = await prisma.role.upsert({
    where: { name: RoleName.ADMIN },
    update: {},
    create: {
      name: RoleName.ADMIN,
      description: 'Platform administrator with approval and user management permissions',
    },
  });

  const userRole = await prisma.role.upsert({
    where: { name: RoleName.REGISTERED_USER },
    update: {},
    create: {
      name: RoleName.REGISTERED_USER,
      description: 'Registered educator or student user',
    },
  });

  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@pyqstudio.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || '';
  const demoEmail = process.env.SEED_USER_EMAIL || 'educator@pyqstudio.local';
  const demoPassword = process.env.SEED_USER_PASSWORD || '';

  if (adminPassword) {
    const adminPasswordHash = await bcrypt.hash(adminPassword, 10);
    await prisma.user.upsert({
      where: { email: adminEmail },
      update: {},
      create: {
        name: 'PYQ Studio Admin',
        email: adminEmail,
        passwordHash: adminPasswordHash,
        roleId: adminRole.id,
        isActive: true,
      },
    });
  } else {
    console.log('Skipping Admin seed user (set SEED_ADMIN_PASSWORD in .env to create).');
  }

  if (demoPassword) {
    const demoPasswordHash = await bcrypt.hash(demoPassword, 10);
    await prisma.user.upsert({
      where: { email: demoEmail },
      update: {},
      create: {
        name: 'Demo Educator',
        email: demoEmail,
        passwordHash: demoPasswordHash,
        roleId: userRole.id,
        isActive: true,
      },
    });
  } else {
    console.log('Skipping Demo Educator seed user (set SEED_USER_PASSWORD in .env to create).');
  }

  const defaultTaxonomy = [
    {
      name: 'Biology',
      slug: 'biology',
      description: 'NEET, NCERT, and Competitive Biology PYQs',
      chapters: [
        { name: 'Reproduction in Organisms', slug: 'reproduction-in-organisms', orderIndex: 1 },
        { name: 'Human Reproduction', slug: 'human-reproduction', orderIndex: 2 },
        { name: 'Reproductive Health', slug: 'reproductive-health', orderIndex: 3 },
        { name: 'Genetics and Evolution', slug: 'genetics-and-evolution', orderIndex: 4 },
        { name: 'Cell Biology', slug: 'cell-biology', orderIndex: 5 },
      ],
    },
    {
      name: 'Physics',
      slug: 'physics',
      description: 'Mechanics, Electromagnetism, Optics, and Modern Physics',
      chapters: [
        { name: 'Kinematics', slug: 'kinematics', orderIndex: 1 },
        { name: 'Laws of Motion', slug: 'laws-of-motion', orderIndex: 2 },
        { name: 'Electrostatics', slug: 'electrostatics', orderIndex: 3 },
      ],
    },
    {
      name: 'Chemistry',
      slug: 'chemistry',
      description: 'Physical, Organic, and Inorganic Chemistry',
      chapters: [
        { name: 'Atomic Structure', slug: 'atomic-structure', orderIndex: 1 },
        { name: 'Chemical Bonding', slug: 'chemical-bonding', orderIndex: 2 },
        { name: 'Organic Reaction Mechanisms', slug: 'organic-reaction-mechanisms', orderIndex: 3 },
      ],
    },
    {
      name: 'General Studies',
      slug: 'general-studies',
      description: 'UPSC, SSC, and State PSC Previous Year Questions',
      chapters: [
        { name: 'Indian Polity', slug: 'indian-polity', orderIndex: 1 },
        { name: 'Modern History', slug: 'modern-history', orderIndex: 2 },
        { name: 'Geography & Environment', slug: 'geography-environment', orderIndex: 3 },
      ],
    },
  ];

  for (const subjectData of defaultTaxonomy) {
    const subject = await prisma.subject.upsert({
      where: { slug: subjectData.slug },
      update: { description: subjectData.description },
      create: {
        name: subjectData.name,
        slug: subjectData.slug,
        description: subjectData.description,
      },
    });

    for (const ch of subjectData.chapters) {
      await prisma.chapter.upsert({
        where: {
          subjectId_slug: {
            subjectId: subject.id,
            slug: ch.slug,
          },
        },
        update: { name: ch.name, orderIndex: ch.orderIndex },
        create: {
          subjectId: subject.id,
          name: ch.name,
          slug: ch.slug,
          orderIndex: ch.orderIndex,
        },
      });
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
