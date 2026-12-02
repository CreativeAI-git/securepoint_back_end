import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function parseCustomData(data) {
  if (!data) return null;
  if (typeof data === "object") return data;
  try {
    return JSON.parse(data);
  } catch (_) {
    return null;
  }
}

function formatAsset(asset, baseurl) {
  const formatted = { ...asset };
  if (formatted.AssetImages && Array.isArray(formatted.AssetImages)) {
    formatted.AssetImages = formatted.AssetImages.map((img) => ({
      ...img,
      image_url: img.image_url && !img.image_url.startsWith("http")
        ? `${baseurl}/images/${img.image_url}`
        : img.image_url,
    }));
  }
  if (formatted.user && formatted.user.avatar_url && !formatted.user.avatar_url.startsWith("http")) {
    formatted.user = {
      ...formatted.user,
      avatar_url: `${baseurl}/images/${formatted.user.avatar_url}`,
    };
  }
  const isMissing = formatted.status ? formatted.status.trim().toLowerCase() === "missing" : false;
  formatted.is_missing = isMissing;
  formatted.isMissing = isMissing;
  return formatted;
}

// -------------------------------------------------------------
// ADMIN SERVICES
// -------------------------------------------------------------

let tableChecked = false;

export async function ensureHomeSectionTable() {
  if (tableChecked) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS homesection (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        sectionType VARCHAR(50) NOT NULL DEFAULT 'ASSET_LIST',
        filterCriteria VARCHAR(100) NOT NULL DEFAULT 'RECENT',
        layout VARCHAR(50) NOT NULL DEFAULT 'GRID',
        displayOrder INT NOT NULL DEFAULT 1,
        isActive TINYINT(1) NOT NULL DEFAULT 1,
        itemLimit INT NOT NULL DEFAULT 6,
        customData LONGTEXT NULL,
        createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    tableChecked = true;
  } catch (err) {
    console.error("ensureHomeSectionTable error:", err.message);
  }
}

export async function getAllHomeSectionsAdmin() {
  await ensureHomeSectionTable();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData, 
            DATE_FORMAT(createdAt, "%Y-%m-%d %T") as createdAt, 
            DATE_FORMAT(updatedAt, "%Y-%m-%d %T") as updatedAt 
     FROM homesection 
     ORDER BY displayOrder ASC, id ASC`
  );
  return rows.map((r) => ({
    ...r,
    id: Number(r.id),
    displayOrder: Number(r.displayOrder),
    isActive: Boolean(r.isActive),
    itemLimit: Number(r.itemLimit || 6),
    customData: parseCustomData(r.customData),
  }));
}

export async function createHomeSectionAdmin(data) {
  await ensureHomeSectionTable();
  const {
    title,
    sectionType = "ASSET_LIST",
    filterCriteria = "RECENT",
    layout = "GRID",
    displayOrder = 1,
    isActive = true,
    itemLimit = 6,
    customData = null,
  } = data;

  const serializedCustomData = customData ? JSON.stringify(customData) : null;

  await prisma.$executeRawUnsafe(
    `INSERT INTO homesection (title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    title,
    sectionType,
    filterCriteria,
    layout,
    Number(displayOrder),
    isActive ? 1 : 0,
    Number(itemLimit),
    serializedCustomData
  );

  const [inserted] = await prisma.$queryRawUnsafe(
    `SELECT id, title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData,
            DATE_FORMAT(createdAt, "%Y-%m-%d %T") as createdAt, 
            DATE_FORMAT(updatedAt, "%Y-%m-%d %T") as updatedAt 
     FROM homesection WHERE id = LAST_INSERT_ID()`
  );
  return {
    ...inserted,
    id: Number(inserted.id),
    displayOrder: Number(inserted.displayOrder),
    isActive: Boolean(inserted.isActive),
    itemLimit: Number(inserted.itemLimit),
    customData: parseCustomData(inserted.customData),
  };
}

export async function updateHomeSectionAdmin(id, data) {
  const numId = Number(id);
  const existingRows = await prisma.$queryRawUnsafe(
    `SELECT id, title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData FROM homesection WHERE id = ?`,
    numId
  );
  if (!existingRows || existingRows.length === 0) {
    return null;
  }
  const current = existingRows[0];

  const title = data.title !== undefined ? data.title : current.title;
  const sectionType = data.sectionType !== undefined ? data.sectionType : current.sectionType;
  const filterCriteria = data.filterCriteria !== undefined ? data.filterCriteria : current.filterCriteria;
  const layout = data.layout !== undefined ? data.layout : current.layout;
  const displayOrder = data.displayOrder !== undefined ? Number(data.displayOrder) : Number(current.displayOrder);
  const isActive = data.isActive !== undefined ? (data.isActive ? 1 : 0) : current.isActive;
  const itemLimit = data.itemLimit !== undefined ? Number(data.itemLimit) : Number(current.itemLimit);
  const customData = data.customData !== undefined
    ? (data.customData ? JSON.stringify(data.customData) : null)
    : current.customData;

  await prisma.$executeRawUnsafe(
    `UPDATE homesection 
     SET title = ?, sectionType = ?, filterCriteria = ?, layout = ?, displayOrder = ?, isActive = ?, itemLimit = ?, customData = ?
     WHERE id = ?`,
    title,
    sectionType,
    filterCriteria,
    layout,
    displayOrder,
    isActive,
    itemLimit,
    customData,
    numId
  );

  const [updated] = await prisma.$queryRawUnsafe(
    `SELECT id, title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData,
            DATE_FORMAT(createdAt, "%Y-%m-%d %T") as createdAt, 
            DATE_FORMAT(updatedAt, "%Y-%m-%d %T") as updatedAt 
     FROM homesection WHERE id = ?`,
    numId
  );
  return {
    ...updated,
    id: Number(updated.id),
    displayOrder: Number(updated.displayOrder),
    isActive: Boolean(updated.isActive),
    itemLimit: Number(updated.itemLimit),
    customData: parseCustomData(updated.customData),
  };
}

export async function deleteHomeSectionAdmin(id) {
  const numId = Number(id);
  const res = await prisma.$executeRawUnsafe(
    `DELETE FROM homesection WHERE id = ?`,
    numId
  );
  return res > 0;
}

export async function reorderHomeSectionsAdmin(orderList) {
  // orderList: [ { id: 1, displayOrder: 1 }, { id: 2, displayOrder: 2 } ]
  if (Array.isArray(orderList)) {
    for (const item of orderList) {
      if (item.id && item.displayOrder !== undefined) {
        await prisma.$executeRawUnsafe(
          `UPDATE homesection SET displayOrder = ? WHERE id = ?`,
          Number(item.displayOrder),
          Number(item.id)
        );
      }
    }
  }
  return getAllHomeSectionsAdmin();
}

// -------------------------------------------------------------
// USER / PUBLIC HOME PAGE DYNAMIC SECTIONS FETCHER
// -------------------------------------------------------------

export async function getActiveHomeSectionsWithData({ baseurl, excludeUserId = null } = {}) {
  try {
    await ensureHomeSectionTable();
    const rawSections = await prisma.$queryRawUnsafe(
      `SELECT id, title, sectionType, filterCriteria, layout, displayOrder, isActive, itemLimit, customData 
       FROM homesection 
       WHERE isActive = 1 
       ORDER BY displayOrder ASC, id ASC`
    );

    if (!rawSections || rawSections.length === 0) {
      return [];
    }

    const sectionsWithData = await Promise.all(
      rawSections.map(async (sec) => {
        const sectionId = Number(sec.id);
        const title = sec.title;
        const sectionType = sec.sectionType;
        const filterCriteria = (sec.filterCriteria || "").toUpperCase();
        const layout = sec.layout || "GRID";
        const limit = Number(sec.itemLimit) > 0 ? Number(sec.itemLimit) : 6;
        const customData = parseCustomData(sec.customData);

        let data = [];

        // 1. ASSET LIST
        if (sectionType === "ASSET_LIST") {
          const whereClause = {
            blockStatus: 1,
            ...(excludeUserId ? { userId: { not: excludeUserId } } : {}),
          };

          let orderBy = { createdAt: "desc" };

          if (filterCriteria === "MISSING") {
            whereClause.OR = [
              { status: { equals: "missing" } },
              { status: { equals: "Missing" } },
              { status: { equals: "MISSING" } },
            ];
          } else if (filterCriteria === "PROMOTED") {
            whereClause.promote = { gt: 0 };
            orderBy = [{ promote: "desc" }, { createdAt: "desc" }];
          } else if (filterCriteria.startsWith("CATEGORY_ID:")) {
            const catId = Number(filterCriteria.split(":")[1]);
            if (!Number.isNaN(catId)) {
              whereClause.categoryId = catId;
            }
          }

          const rawAssets = await prisma.asset.findMany({
            where: whereClause,
            include: {
              AssetImages: true,
              user: {
                select: {
                  id: true,
                  full_name: true,
                  avatar_url: true,
                },
              },
            },
            orderBy,
            take: limit,
          });

          data = rawAssets.map((asset) => formatAsset(asset, baseurl));
        } else if (sectionType === "BANNER") {
          // Banners from customData
          if (Array.isArray(customData)) {
            data = customData.map((b) => ({
              ...b,
              imageUrl: b.imageUrl && !b.imageUrl.startsWith("http")
                ? `${baseurl}${b.imageUrl.startsWith("/") ? "" : "/"}${b.imageUrl}`
                : b.imageUrl,
            }));
          } else if (customData && typeof customData === "object") {
            data = [
              {
                ...customData,
                imageUrl: customData.imageUrl && !customData.imageUrl.startsWith("http")
                  ? `${baseurl}${customData.imageUrl.startsWith("/") ? "" : "/"}${customData.imageUrl}`
                  : customData.imageUrl,
              },
            ];
          } else {
            data = [];
          }
        } else if (sectionType === "CATEGORY_SHOWCASE") {
          // Highlight categories or assets under categories
          const categories = await prisma.category.findMany({
            take: limit,
            orderBy: [{ display_order: "asc" }, { id: "asc" }],
          });
          data = categories.map((cat) => ({
            ...cat,
            categoryImage: cat.categoryImage && !cat.categoryImage.startsWith("http")
              ? `${baseurl}/images/${cat.categoryImage}`
              : cat.categoryImage,
          }));
        }

        return {
          sectionId,
          title,
          sectionType,
          filterCriteria: sec.filterCriteria,
          layout,
          displayOrder: Number(sec.displayOrder),
          itemLimit: limit,
          data,
        };
      })
    );

    return sectionsWithData;
  } catch (error) {
    console.error("Error fetching active home sections:", error);
    return [];
  }
}
