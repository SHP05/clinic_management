import { z } from 'zod';
import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '@vaidyadesk/database';
import { authenticate, loadContext, anyClinicStaff, requireTenant, doctorOrAbove } from '../../middleware/auth.js';
import { validateBody, validateQuery, validateParams } from '../../middleware/validate.js';
import { response, buildPaginationMeta } from '../../shared/utils/response.js';
import { NotFoundError, ValidationError } from '../../shared/types/errors.js';

const createItemSchema = z.object({
  inventoryId: z.string().cuid().optional(),
  medicineCatalogId: z.string().optional(),
  name: z.string().min(1).max(200),
  genericName: z.string().optional(),
  category: z.enum(['HOMEOPATHIC_REMEDY','AYURVEDIC_HERB','AYURVEDIC_FORMULATION','BIOCHEMIC','BACH_FLOWER','MOTHER_TINCTURE','PATENT_MEDICINE','NUTRITIONAL_SUPPLEMENT']).default('HOMEOPATHIC_REMEDY'),
  sku: z.string().optional(),
  manufacturer: z.string().optional(),
  potency: z.string().optional(),
  form: z.string().optional(),
  unit: z.string().default('unit'),
  quantity: z.coerce.number().min(0).default(0),
  minStockLevel: z.coerce.number().min(0).default(10),
  purchasePrice: z.coerce.number().optional(),
  sellingPrice: z.coerce.number().optional(),
  mrp: z.coerce.number().optional(),
  gstPercent: z.coerce.number().default(0),
  location: z.string().optional(),
  notes: z.string().optional(),
});

const updateStockSchema = z.object({
  type: z.enum(['PURCHASE','SALE','ADJUSTMENT','RETURN','EXPIRY_WRITE_OFF']),
  quantity: z.coerce.number(),
  unitPrice: z.coerce.number().optional(),
  batchNumber: z.string().optional(),
  expiryDate: z.coerce.date().optional(),
  reference: z.string().optional(),
  notes: z.string().optional(),
});

const listQuerySchema = z.object({
  page: z.coerce.number().default(1),
  limit: z.coerce.number().default(30),
  search: z.string().optional(),
  category: z.string().optional(),
  lowStock: z.coerce.boolean().optional(),
  sortBy: z.enum(['name','quantity','createdAt']).default('name'),
  sortOrder: z.enum(['asc','desc']).default('asc'),
});

const idParam = z.object({ id: z.string().cuid() });

class InventoryRepository {
  async ensureDefaultInventory(tenantId: string): Promise<string> {
    let inv = await prisma.inventory.findFirst({ where: { tenantId, isActive: true } });
    if (!inv) {
      inv = await prisma.inventory.create({ data: { tenantId, name: 'Main Store' } });
    }
    return inv.id;
  }

  async create(tenantId: string, data: z.infer<typeof createItemSchema>) {
    const inventoryId = data.inventoryId ?? await this.ensureDefaultInventory(tenantId);
    return prisma.inventoryItem.create({
      data: { ...data, tenantId, inventoryId },
    });
  }

  async findAll(tenantId: string, query: z.infer<typeof listQuerySchema>) {
    const { page, limit, search, category, lowStock } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.InventoryItemWhereInput = {
      tenantId, isActive: true,
      ...(category && { category: category as never }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { genericName: { contains: search, mode: 'insensitive' } },
          { sku: { contains: search, mode: 'insensitive' } },
          { manufacturer: { contains: search, mode: 'insensitive' } },
        ],
      }),
      ...(lowStock && { quantity: { lte: prisma.inventoryItem.fields.minStockLevel as never } }),
    };

    const [items, total] = await prisma.$transaction([
      prisma.inventoryItem.findMany({
        where, skip, take: limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          medicineCatalog: { select: { name: true, abbreviation: true } },
          supplier: { select: { name: true } },
          _count: { select: { transactions: true } },
        },
      }),
      prisma.inventoryItem.count({ where }),
    ]);

    // For each item, find the nearest (earliest) expiry date from its PURCHASE transactions
    const itemsWithExpiry = await Promise.all(
      items.map(async (item) => {
        const nearestExpiryTx = await prisma.inventoryTransaction.findFirst({
          where: {
            itemId: item.id,
            type: 'PURCHASE',
            expiryDate: { not: null, gte: new Date() },
          },
          orderBy: { expiryDate: 'asc' },
          select: { expiryDate: true, batchNumber: true },
        });
        return {
          ...item,
          nearestExpiry: nearestExpiryTx?.expiryDate ?? null,
          nearestExpiryBatch: nearestExpiryTx?.batchNumber ?? null,
        };
      })
    );

    return { items: itemsWithExpiry, total };
  }

  async findById(id: string, tenantId: string) {
    return prisma.inventoryItem.findFirst({
      where: { id, tenantId, isActive: true },
      include: {
        transactions: { orderBy: { createdAt: 'desc' }, take: 20 },
        supplier: true,
        medicineCatalog: true,
      },
    });
  }

  async update(id: string, data: Prisma.InventoryItemUpdateInput) {
    return prisma.inventoryItem.update({ where: { id }, data });
  }

  async updateStock(id: string, tenantId: string, data: z.infer<typeof updateStockSchema>, userId: string) {
    const item = await this.findById(id, tenantId);
    if (!item) throw new NotFoundError('Inventory item');

    const delta = ['PURCHASE', 'RETURN', 'ADJUSTMENT'].includes(data.type) ? Math.abs(data.quantity)
      : -Math.abs(data.quantity);

    const newQty = item.quantity + delta;
    if (newQty < 0) throw new ValidationError('Insufficient stock. Current stock: ' + item.quantity);

    return prisma.$transaction([
      prisma.inventoryItem.update({
        where: { id },
        data: { quantity: newQty, updatedAt: new Date() },
      }),
      prisma.inventoryTransaction.create({
        data: {
          tenantId, itemId: id,
          type: data.type as never,
          quantity: data.quantity,
          balanceBefore: item.quantity,
          balanceAfter: newQty,
          unitPrice: data.unitPrice,
          totalAmount: data.unitPrice ? Math.abs(data.quantity) * data.unitPrice : undefined,
          batchNumber: data.batchNumber,
          expiryDate: data.expiryDate,
          reference: data.reference,
          notes: data.notes,
          performedById: userId,
        },
      }),
    ]);
  }

  async getLowStockAlerts(tenantId: string) {
    return prisma.inventoryItem.findMany({
      where: {
        tenantId, isActive: true,
        quantity: { lte: 10 },
      },
      select: { id: true, name: true, quantity: true, minStockLevel: true, potency: true, form: true },
      orderBy: { quantity: 'asc' },
      take: 20,
    });
  }

  async getExpiryAlerts(tenantId: string) {
    const thirtyDaysLater = new Date(Date.now() + 30 * 86400000);
    // Find purchase transactions with expiry dates coming up, for items that still have stock
    const expiringTransactions = await prisma.inventoryTransaction.findMany({
      where: {
        tenantId,
        type: 'PURCHASE',
        expiryDate: { lte: thirtyDaysLater, not: null },
        item: { isActive: true, quantity: { gt: 0 } },
      },
      select: {
        id: true, batchNumber: true, expiryDate: true, quantity: true,
        item: { select: { id: true, name: true, quantity: true, potency: true, form: true } },
      },
      orderBy: { expiryDate: 'asc' },
    });

    // Deduplicate by item — show the item with its earliest expiring batch
    const seen = new Set<string>();
    return expiringTransactions
      .filter(tx => {
        if (seen.has(tx.item.id)) return false;
        seen.add(tx.item.id);
        return true;
      })
      .map(tx => ({
        id: tx.item.id,
        name: tx.item.name,
        quantity: tx.item.quantity,
        potency: tx.item.potency,
        form: tx.item.form,
        batchNumber: tx.batchNumber,
        expiryDate: tx.expiryDate,
      }));
  }

  async getStockSummary(tenantId: string) {
    const thirtyDaysLater = new Date(Date.now() + 30 * 86400000);
    const [totalItems, lowStock, expiringSoon, totalValue] = await Promise.all([
      prisma.inventoryItem.count({ where: { tenantId, isActive: true } }),
      prisma.inventoryItem.count({ where: { tenantId, isActive: true, quantity: { lte: 10 } } }),
      // Count distinct items that have at least one purchase transaction expiring within 30 days
      prisma.inventoryTransaction.findMany({
        where: {
          tenantId, type: 'PURCHASE',
          expiryDate: { lte: thirtyDaysLater, not: null },
          item: { isActive: true, quantity: { gt: 0 } },
        },
        select: { itemId: true },
        distinct: ['itemId'],
      }).then(txs => txs.length),
      prisma.inventoryItem.aggregate({
        where: { tenantId, isActive: true },
        _sum: { sellingPrice: true },
      }),
    ]);
    return { totalItems, lowStock, expiringSoon, totalValue: totalValue._sum.sellingPrice ?? 0 };
  }
}

const inventoryRepository = new InventoryRepository();

class InventoryController {
  async create(req: Request, res: Response) {
    const item = await inventoryRepository.create(req.tenantId!, req.body);
    response.created(res, item, 'Item added to inventory');
  }
  async list(req: Request, res: Response) {
    const { items, total } = await inventoryRepository.findAll(req.tenantId!, req.query as never);
    response.paginated(res, items, buildPaginationMeta(total, Number(req.query['page'] ?? 1), Number(req.query['limit'] ?? 30)));
  }
  async getById(req: Request, res: Response) {
    const item = await inventoryRepository.findById(req.params['id']!, req.tenantId!);
    if (!item) throw new NotFoundError('Inventory item');
    response.success(res, item);
  }
  async update(req: Request, res: Response) {
    const item = await inventoryRepository.update(req.params['id']!, req.body);
    response.success(res, item, 'Item updated');
  }
  async updateStock(req: Request, res: Response) {
    const [updated] = await inventoryRepository.updateStock(req.params['id']!, req.tenantId!, req.body, req.userId!);
    response.success(res, updated, 'Stock updated successfully');
  }
  async getLowStock(req: Request, res: Response) {
    const data = await inventoryRepository.getLowStockAlerts(req.tenantId!);
    response.success(res, data);
  }
  async getExpiryAlerts(req: Request, res: Response) {
    const data = await inventoryRepository.getExpiryAlerts(req.tenantId!);
    response.success(res, data);
  }
  async getSummary(req: Request, res: Response) {
    const data = await inventoryRepository.getStockSummary(req.tenantId!);
    response.success(res, data);
  }
}

const inventoryController = new InventoryController();

const inventoryRouter = Router();
inventoryRouter.use(authenticate, loadContext, requireTenant, anyClinicStaff);

inventoryRouter.get('/summary', inventoryController.getSummary.bind(inventoryController));
inventoryRouter.get('/alerts/low-stock', inventoryController.getLowStock.bind(inventoryController));
inventoryRouter.get('/alerts/expiry', inventoryController.getExpiryAlerts.bind(inventoryController));
inventoryRouter.post('/', doctorOrAbove, validateBody(createItemSchema), inventoryController.create.bind(inventoryController));
inventoryRouter.get('/', validateQuery(listQuerySchema), inventoryController.list.bind(inventoryController));
inventoryRouter.get('/:id', validateParams(idParam), inventoryController.getById.bind(inventoryController));
inventoryRouter.put('/:id', validateParams(idParam), doctorOrAbove, validateBody(createItemSchema.partial()), inventoryController.update.bind(inventoryController));
inventoryRouter.post('/:id/stock', validateParams(idParam), validateBody(updateStockSchema), inventoryController.updateStock.bind(inventoryController));

export { inventoryRouter };
