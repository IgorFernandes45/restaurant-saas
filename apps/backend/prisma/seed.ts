import { PrismaClient, ProductSector, SubscriptionStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);

  const [starterPlan, proPlan] = await Promise.all([
    prisma.plan.upsert({
      where: { slug: 'starter' },
      update: {},
      create: {
        name: 'Starter',
        slug: 'starter',
        priceMonthly: 199,
        maxTables: 20,
        maxUsers: 12,
        featuresJson: ['QR Code', 'Pedidos', 'Painel do garçom'],
      },
    }),
    prisma.plan.upsert({
      where: { slug: 'pro' },
      update: {},
      create: {
        name: 'Pro',
        slug: 'pro',
        priceMonthly: 399,
        maxTables: 60,
        maxUsers: 40,
        featuresJson: ['Delivery', 'KDS', 'Dashboard SaaS', 'QR ilimitado'],
      },
    }),
  ]);

  await prisma.platformUser.upsert({
    where: { email: 'owner@saas.com' },
    update: {},
    create: {
      name: 'Owner SaaS',
      email: 'owner@saas.com',
      passwordHash,
      role: 'OWNER',
    },
  });

  const restaurant = await prisma.restaurant.upsert({
    where: { slug: 'restaurante-demo' },
    update: {},
    create: {
      name: 'Restaurante Demo',
      slug: 'restaurante-demo',
      subdomain: 'demo',
      contactEmail: 'contato@demo.com',
      contactPhone: '11999999999',
      primaryColor: '#16a34a',
      deliveryFee: 8,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      settings: {
        create: {
          whatsappPhone: '11999999999',
          serviceFeePercent: 10,
          serviceFeeDefaultEnabled: true,
          couvertEnabled: false,
          couvertValue: 0,
          couvertLabel: 'Couvert artistico',
          themeJson: { heroVariant: 'premium-dark', accentColor: '#16a34a' },
        },
      },
    },
  });

  const existingSubscription = await prisma.subscription.findFirst({ where: { restaurantId: restaurant.id } });
  if (!existingSubscription) {
    await prisma.subscription.create({
      data: {
        restaurantId: restaurant.id,
        planId: proPlan.id,
        status: SubscriptionStatus.ACTIVE,
        priceMonthly: proPlan.priceMonthly,
        nextBillingAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
  }

  const users = [
    { name: 'Admin Demo', email: 'admin@demo.com', role: UserRole.ADMIN },
    { name: 'Garçom Demo', email: 'garcom@demo.com', role: UserRole.WAITER },
    { name: 'Cozinha Demo', email: 'cozinha@demo.com', role: UserRole.KITCHEN },
    { name: 'Bar Demo', email: 'bar@demo.com', role: UserRole.BARMAN },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { restaurantId_email: { restaurantId: restaurant.id, email: user.email } },
      update: {},
      create: { restaurantId: restaurant.id, name: user.name, email: user.email, passwordHash, role: user.role },
    });
  }

  for (let index = 1; index <= 12; index += 1) {
    await prisma.table.upsert({
      where: { restaurantId_number: { restaurantId: restaurant.id, number: index } },
      update: {},
      create: {
        restaurantId: restaurant.id,
        number: index,
        label: `Mesa ${index}`,
        qrcodeToken: `${index}-${randomUUID()}`,
      },
    });
  }

  let burgers = await prisma.category.findFirst({ where: { restaurantId: restaurant.id, name: 'Hambúrgueres' } });
  if (!burgers) {
    burgers = await prisma.category.create({ data: { restaurantId: restaurant.id, name: 'Hambúrgueres', sortOrder: 1 } });
  }

  let drinks = await prisma.category.findFirst({ where: { restaurantId: restaurant.id, name: 'Bebidas' } });
  if (!drinks) {
    drinks = await prisma.category.create({ data: { restaurantId: restaurant.id, name: 'Bebidas', sortOrder: 2 } });
  }

  const existingProducts = await prisma.product.count({ where: { restaurantId: restaurant.id } });
  if (!existingProducts) {
    await prisma.product.createMany({
      data: [
        {
          restaurantId: restaurant.id,
          categoryId: burgers.id,
          name: 'Hambúrguer da Casa',
          description: 'Blend artesanal, queijo, bacon e molho da casa',
          imageUrl: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
          price: 28.9,
          sector: ProductSector.KITCHEN,
          isFeatured: true,
        },
        {
          restaurantId: restaurant.id,
          categoryId: burgers.id,
          name: 'Batata Frita',
          description: 'Porcao crocante para compartilhar',
          imageUrl: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=80',
          price: 16.9,
          sector: ProductSector.KITCHEN,
        },
        {
          restaurantId: restaurant.id,
          categoryId: drinks.id,
          name: 'Refrigerante Lata',
          description: '350ml',
          imageUrl: 'https://images.unsplash.com/photo-1581636625402-29b2a704ef13?auto=format&fit=crop&w=900&q=80',
          price: 6.5,
          sector: ProductSector.BAR,
        },
        {
          restaurantId: restaurant.id,
          categoryId: drinks.id,
          name: 'Gin Tônica',
          description: 'Drink autoral',
          imageUrl: 'https://images.unsplash.com/photo-1514362545857-3bc16c4c7d1b?auto=format&fit=crop&w=900&q=80',
          price: 25.9,
          sector: ProductSector.BAR,
          isFeatured: true,
        },
      ],
    });
  }


  const secondRestaurant = await prisma.restaurant.upsert({
    where: { slug: 'bistrô-bravo'.replace('ô','o') },
    update: {},
    create: {
      name: 'Bistro Bravo',
      slug: 'bistro-bravo',
      subdomain: 'bravo',
      contactEmail: 'contato@bravo.com',
      contactPhone: '21999999999',
      primaryColor: '#f59e0b',
      deliveryFee: 10,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      settings: {
        create: {
          whatsappPhone: '21999999999',
          serviceFeePercent: 10,
          serviceFeeDefaultEnabled: true,
          couvertEnabled: false,
          couvertValue: 0,
          couvertLabel: 'Couvert artistico',
          themeJson: { heroVariant: 'premium-dark', accentColor: '#f59e0b' },
        },
      },
    },
  });

  const secondSubscription = await prisma.subscription.findFirst({ where: { restaurantId: secondRestaurant.id } });
  if (!secondSubscription) {
    await prisma.subscription.create({
      data: {
        restaurantId: secondRestaurant.id,
        planId: starterPlan.id,
        status: SubscriptionStatus.TRIAL,
        priceMonthly: starterPlan.priceMonthly,
        trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        nextBillingAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
  }

  await prisma.user.upsert({
    where: { restaurantId_email: { restaurantId: secondRestaurant.id, email: 'admin@bravo.com' } },
    update: {},
    create: {
      restaurantId: secondRestaurant.id,
      name: 'Admin Bravo',
      email: 'admin@bravo.com',
      passwordHash,
      role: UserRole.ADMIN,
    },
  });

  console.log('Seed V7 concluido');
  console.log('Platform owner: owner@saas.com / 123456');
  console.log('Tenant demo: admin@demo.com / 123456');
  console.log('Slug demo: restaurante-demo');
  console.log(`Planos disponíveis: ${starterPlan.slug}, ${proPlan.slug}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
