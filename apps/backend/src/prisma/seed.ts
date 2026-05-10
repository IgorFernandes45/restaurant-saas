import {
  PlatformUserRole,
  PrismaClient,
  ProductSector,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);

  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.deliveryZone.deleteMany();
  await prisma.productExtra.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.table.deleteMany();
  await prisma.user.deleteMany();
  await prisma.subscription.deleteMany();
  await prisma.platformUser.deleteMany();
  await prisma.restaurantSettings.deleteMany();
  await prisma.restaurant.deleteMany();
  await prisma.plan.deleteMany();

  const basicPlan = await prisma.plan.create({
    data: {
      name: 'Plano Basic',
      slug: 'basic',
      priceMonthly: 9900,
      isActive: true,
    },
  });

  const proPlan = await prisma.plan.create({
    data: {
      name: 'Plano Pro',
      slug: 'pro',
      priceMonthly: 19900,
      isActive: true,
    },
  });

  const restauranteDemo = await prisma.restaurant.create({
    data: {
      name: 'Restaurante Demo',
      slug: 'restaurante-demo',
      isActive: true,
    },
  });

  const bistroBravo = await prisma.restaurant.create({
    data: {
      name: 'Bistro Bravo',
      slug: 'bistro-bravo',
      isActive: true,
    },
  });

  await prisma.platformUser.create({
    data: {
      name: 'Owner SaaS',
      email: 'owner@saas.com',
      passwordHash,
      role: PlatformUserRole.OWNER,
      isActive: true,
    },
  });

  await prisma.subscription.create({
    data: {
      restaurantId: restauranteDemo.id,
      planId: basicPlan.id,
      status: SubscriptionStatus.ACTIVE,
    },
  });

  await prisma.subscription.create({
    data: {
      restaurantId: bistroBravo.id,
      planId: proPlan.id,
      status: SubscriptionStatus.TRIAL,
    },
  });

  await prisma.user.createMany({
    data: [
      {
        name: 'Admin Demo',
        email: 'admin@demo.com',
        passwordHash,
        role: UserRole.ADMIN,
        restaurantId: restauranteDemo.id,
        isActive: true,
      },
      {
        name: 'Carlos Garcom',
        email: 'garcom@demo.com',
        passwordHash,
        role: UserRole.WAITER,
        restaurantId: restauranteDemo.id,
        isActive: true,
      },
      {
        name: 'Cozinha Demo',
        email: 'cozinha@demo.com',
        passwordHash,
        role: UserRole.KITCHEN,
        restaurantId: restauranteDemo.id,
        isActive: true,
      },
      {
        name: 'Bar Demo',
        email: 'bar@demo.com',
        passwordHash,
        role: UserRole.BARMAN,
        restaurantId: restauranteDemo.id,
        isActive: true,
      },
      {
        name: 'Admin Bravo',
        email: 'admin@bravo.com',
        passwordHash,
        role: UserRole.ADMIN,
        restaurantId: bistroBravo.id,
        isActive: true,
      },
    ],
  });

  const lanches = await prisma.category.create({
    data: { name: 'Lanches', restaurantId: restauranteDemo.id, isActive: true },
  });
  const porcoes = await prisma.category.create({
    data: { name: 'Porcoes', restaurantId: restauranteDemo.id, isActive: true },
  });
  const bebidas = await prisma.category.create({
    data: { name: 'Bebidas', restaurantId: restauranteDemo.id, isActive: true },
  });
  const pratosBravo = await prisma.category.create({
    data: { name: 'Pratos', restaurantId: bistroBravo.id, isActive: true },
  });
  const bebidasBravo = await prisma.category.create({
    data: { name: 'Bebidas', restaurantId: bistroBravo.id, isActive: true },
  });

  const hamburguer = await prisma.product.create({
    data: {
      restaurantId: restauranteDemo.id,
      categoryId: lanches.id,
      name: 'Hamburguer da Casa',
      description: 'Pao brioche, carne artesanal, queijo e molho especial',
      price: 28.9,
      imageUrl:
        'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.KITCHEN,
      isActive: true,
    },
  });

  await prisma.product.create({
    data: {
      restaurantId: restauranteDemo.id,
      categoryId: porcoes.id,
      name: 'Batata Frita',
      description: 'Porcao crocante com molho da casa',
      price: 15.5,
      imageUrl:
        'https://images.unsplash.com/photo-1576107232684-1279f390859f?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.KITCHEN,
      isActive: true,
    },
  });

  const suco = await prisma.product.create({
    data: {
      restaurantId: restauranteDemo.id,
      categoryId: bebidas.id,
      name: 'Suco Natural',
      description: 'Copo 400ml',
      price: 9.9,
      imageUrl:
        'https://images.unsplash.com/photo-1623065422902-30a2d299bbe4?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.BAR,
      isActive: true,
    },
  });

  await prisma.product.create({
    data: {
      restaurantId: restauranteDemo.id,
      categoryId: bebidas.id,
      name: 'Refrigerante Lata',
      description: 'Lata 350ml',
      price: 7.5,
      imageUrl:
        'https://images.unsplash.com/photo-1624517452488-04869289c4ca?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.BAR,
      isActive: true,
    },
  });

  await prisma.product.create({
    data: {
      restaurantId: bistroBravo.id,
      categoryId: pratosBravo.id,
      name: 'File ao Molho',
      description: 'File grelhado com molho especial',
      price: 42.9,
      imageUrl:
        'https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.KITCHEN,
      isActive: true,
    },
  });

  await prisma.product.create({
    data: {
      restaurantId: bistroBravo.id,
      categoryId: bebidasBravo.id,
      name: 'Agua com Gas',
      description: 'Garrafa 500ml',
      price: 6.5,
      imageUrl:
        'https://images.unsplash.com/photo-1564419439262-f1ea2b5c6d1b?auto=format&fit=crop&w=900&q=80',
      sector: ProductSector.BAR,
      isActive: true,
    },
  });

  await prisma.productExtra.createMany({
    data: [
      {
        restaurantId: restauranteDemo.id,
        productId: hamburguer.id,
        name: 'Queijo Extra',
        price: 3.5,
        isActive: true,
      },
      {
        restaurantId: restauranteDemo.id,
        productId: hamburguer.id,
        name: 'Bacon',
        price: 4.5,
        isActive: true,
      },
      {
        restaurantId: restauranteDemo.id,
        productId: suco.id,
        name: 'Sem Acucar',
        price: 0,
        isActive: true,
      },
    ],
  });

  for (const number of [1, 2, 3, 4, 5, 6]) {
    await prisma.table.create({
      data: {
        number,
        qrcodeToken: `demo-table-${number}`,
        isActive: true,
        restaurant: { connect: { id: restauranteDemo.id } },
      },
    });
  }

  for (const number of [1, 2, 3]) {
    await prisma.table.create({
      data: {
        number,
        qrcodeToken: `bravo-table-${number}`,
        isActive: true,
        restaurant: { connect: { id: bistroBravo.id } },
      },
    });
  }

  await prisma.restaurantSettings.createMany({
    data: [
      {
        restaurantId: restauranteDemo.id,
        whatsappPhone: '11988887777',
        allowDelivery: true,
        serviceFeePercent: 10,
        serviceFeeDefaultEnabled: true,
        couvertEnabled: false,
        couvertValue: 0,
        couvertLabel: 'Couvert artistico',
      },
      {
        restaurantId: bistroBravo.id,
        whatsappPhone: '11977776666',
        allowDelivery: true,
        serviceFeePercent: 10,
        serviceFeeDefaultEnabled: true,
        couvertEnabled: false,
        couvertValue: 0,
        couvertLabel: 'Couvert artistico',
      },
    ],
  });

  await prisma.deliveryZone.createMany({
    data: [
      {
        restaurantId: restauranteDemo.id,
        label: 'Centro',
        district: 'Centro',
        city: 'Sao Paulo',
        fee: 7.9,
        sortOrder: 1,
      },
      {
        restaurantId: restauranteDemo.id,
        label: 'Jardins',
        district: 'Jardins',
        city: 'Sao Paulo',
        fee: 12.5,
        sortOrder: 2,
      },
      {
        restaurantId: bistroBravo.id,
        label: 'Centro',
        district: 'Centro',
        city: 'Sao Paulo',
        fee: 8.5,
        sortOrder: 1,
      },
    ],
  });

  console.log('✅ Seed executada com sucesso');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error('❌ Erro ao executar seed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });

