import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

let columnEnsured = false;
let ensureColumnPromise = null;

/**
 * Ensures the `display_order` column exists on `SubCategory` table and initializes
 * sequential order per `categoryId` if the column was just added.
 */
export async function ensureSubCategoryDisplayOrderColumn() {
  if (columnEnsured) return;
  if (ensureColumnPromise) return ensureColumnPromise;

  ensureColumnPromise = (async () => {
    try {
      const cols = await prisma.$queryRawUnsafe(
        "SHOW COLUMNS FROM `SubCategory` LIKE 'display_order'"
      );
      if (!cols || cols.length === 0) {
        try {
          await prisma.$executeRawUnsafe(
            "ALTER TABLE `SubCategory` ADD COLUMN `display_order` INT NOT NULL DEFAULT 1"
          );
          const rows = await prisma.$queryRawUnsafe(
            "SELECT id, categoryId FROM `SubCategory` ORDER BY categoryId ASC, id ASC"
          );
          const perCategoryCounter = new Map();
          for (const row of rows) {
            const catId = Number(row.categoryId);
            const nextOrder = (perCategoryCounter.get(catId) || 0) + 1;
            perCategoryCounter.set(catId, nextOrder);
            await prisma.$executeRawUnsafe(
              "UPDATE `SubCategory` SET `display_order` = ? WHERE `id` = ?",
              nextOrder,
              Number(row.id)
            );
          }
        } catch (alterError) {
          const msg = String(alterError?.message || "");
          if (!msg.includes("Duplicate column name")) {
            throw alterError;
          }
        }
      }
      columnEnsured = true;
    } catch (error) {
      ensureColumnPromise = null;
      throw error;
    }
  })();

  return ensureColumnPromise;
}

/**
 * Fetches subcategories ordered by `display_order ASC, id ASC`.
 * Uses parameterized raw SQL so `display_order` works regardless of Prisma client generation timing.
 */
export async function getOrderedSubCategories({ categoryId = null, search = null } = {}) {
  await ensureSubCategoryDisplayOrderColumn();

  const conditions = [];
  const params = [];

  if (categoryId !== null && categoryId !== undefined && categoryId !== "") {
    const parsedCatId = Number.parseInt(categoryId, 10);
    if (!Number.isNaN(parsedCatId)) {
      conditions.push("`categoryId` = ?");
      params.push(parsedCatId);
    }
  }

  if (search !== null && search !== undefined && String(search).trim() !== "") {
    conditions.push("`subCategory` LIKE ?");
    params.push(`%${String(search).trim()}%`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, subCategory, categoryId, display_order FROM \`SubCategory\` ${whereSql} ORDER BY display_order ASC, id ASC`,
    ...params
  );

  return rows.map((row) => ({
    id: Number(row.id),
    subCategory: row.subCategory,
    categoryId: Number(row.categoryId),
    display_order: Number(row.display_order ?? 1),
  }));
}

/**
 * Fetches a single subcategory by ID including `display_order`.
 */
export async function getSubCategoryById(id) {
  await ensureSubCategoryDisplayOrderColumn();
  const rows = await prisma.$queryRawUnsafe(
    "SELECT id, subCategory, categoryId, display_order FROM `SubCategory` WHERE `id` = ? LIMIT 1",
    Number.parseInt(id, 10)
  );
  if (!rows || rows.length === 0) return null;
  const row = rows[0];
  return {
    id: Number(row.id),
    subCategory: row.subCategory,
    categoryId: Number(row.categoryId),
    display_order: Number(row.display_order ?? 1),
  };
}

/**
 * Fetches ordered subcategories with their parent `category` relation populated.
 */
export async function getOrderedSubCategoriesWithCategory({ categoryId = null, search = null, baseurl = "" } = {}) {
  const subCategories = await getOrderedSubCategories({ categoryId, search });
  if (subCategories.length === 0) return [];

  const categoryIds = [...new Set(subCategories.map((s) => s.categoryId).filter((id) => !Number.isNaN(id)))];
  const categories = categoryIds.length > 0
    ? await prisma.category.findMany({ where: { id: { in: categoryIds } } })
    : [];

  const categoryMap = new Map(
    categories.map((cat) => [
      cat.id,
      {
        ...cat,
        categoryImage:
          baseurl && cat.categoryImage && !cat.categoryImage.startsWith("http")
            ? `${baseurl}/images/${cat.categoryImage}`
            : cat.categoryImage,
      },
    ])
  );

  return subCategories.map((sub) => ({
    ...sub,
    category: categoryMap.get(sub.categoryId) || null,
  }));
}

/**
 * Builds a categoryId -> formatted subCategory[] lookup map preserving input sort order.
 */
export function buildSubCategoryMap(subCategories) {
  const subCategoryMap = new Map();
  for (const sub of subCategories) {
    if (!subCategoryMap.has(sub.categoryId)) {
      subCategoryMap.set(sub.categoryId, []);
    }
    subCategoryMap.get(sub.categoryId).push({
      id: sub.id,
      subCategory: sub.subCategory,
      subCategoryName: sub.subCategory,
      SubcategoryName: sub.subCategory,
      SubCategoryName: sub.subCategory,
      categoryId: sub.categoryId,
      display_order: Number(sub.display_order ?? 1),
    });
  }
  return subCategoryMap;
}

/**
 * Gets the next sequential `display_order` value for a category's subcategories.
 */
export async function getNextSubCategoryDisplayOrder(categoryId) {
  await ensureSubCategoryDisplayOrderColumn();
  const parsedCatId = Number.parseInt(categoryId, 10);
  const rows = await prisma.$queryRawUnsafe(
    "SELECT COALESCE(MAX(display_order), 0) AS maxOrder FROM `SubCategory` WHERE `categoryId` = ?",
    parsedCatId
  );
  return Number(rows?.[0]?.maxOrder || 0) + 1;
}

/**
 * Updates a single subcategory's `display_order`.
 */
export async function setSubCategoryDisplayOrder(id, displayOrder) {
  await ensureSubCategoryDisplayOrderColumn();
  await prisma.$executeRawUnsafe(
    "UPDATE `SubCategory` SET `display_order` = ? WHERE `id` = ?",
    Number.parseInt(displayOrder, 10),
    Number.parseInt(id, 10)
  );
}

/**
 * Validates ownership & updates subcategory display_order values atomically inside a transaction.
 */
export async function reorderSubCategoriesOrder({ categoryId = null, subcategories }) {
  await ensureSubCategoryDisplayOrderColumn();

  const ids = subcategories.map((item) => Number.parseInt(item.id, 10));
  const placeholders = ids.map(() => "?").join(", ");
  const existingRows = await prisma.$queryRawUnsafe(
    `SELECT id, categoryId FROM \`SubCategory\` WHERE \`id\` IN (${placeholders})`,
    ...ids
  );

  if (existingRows.length !== ids.length) {
    return {
      ok: false,
      status: 400,
      message: "One or more subCategory IDs are invalid or do not exist",
    };
  }

  if (categoryId !== null && categoryId !== undefined) {
    const parsedCategoryId = Number.parseInt(categoryId, 10);
    const categoryExists = await prisma.category.findUnique({
      where: { id: parsedCategoryId },
      select: { id: true },
    });
    if (!categoryExists) {
      return {
        ok: false,
        status: 404,
        message: "Category not found",
      };
    }

    const mismatch = existingRows.find((row) => Number(row.categoryId) !== parsedCategoryId);
    if (mismatch) {
      return {
        ok: false,
        status: 400,
        message: `Sub-Category ID ${mismatch.id} does not belong to categoryId ${parsedCategoryId}`,
      };
    }
  }

  await prisma.$transaction(async (tx) => {
    for (const item of subcategories) {
      await tx.$executeRawUnsafe(
        "UPDATE `SubCategory` SET `display_order` = ? WHERE `id` = ?",
        Number.parseInt(item.display_order, 10),
        Number.parseInt(item.id, 10)
      );
    }
  });

  const updated = await getOrderedSubCategories(
    categoryId !== null && categoryId !== undefined ? { categoryId } : {}
  );

  return {
    ok: true,
    data: updated,
  };
}
