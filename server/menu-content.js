export class MenuValidationError extends Error {}

const bannerTextLimits = {
  eyebrow: 100,
  title: 180,
  copy: 500,
  cta: 50,
};

function validateBannerImage(image) {
  if (typeof image !== "string" || image.length > 2048) {
    throw new MenuValidationError("Choose a valid banner photo.");
  }

  if (
    image &&
    !image.startsWith("/images/") &&
    !image.startsWith("/api/product-image?pathname=") &&
    !/^https:\/\//i.test(image)
  ) {
    throw new MenuValidationError("Banner photos must use a secure image URL.");
  }

  return image;
}

function normalizeBanners(banners, existingBanners) {
  const current = Array.isArray(existingBanners) ? existingBanners : [];
  const submitted = Array.isArray(banners) ? banners : current;

  if (!current.length || submitted.length !== current.length) {
    throw new MenuValidationError("All homepage banners are required.");
  }

  return current.map((defaultBanner, index) => {
    const banner = submitted.find((candidate) => candidate?.id === defaultBanner.id) || submitted[index];
    if (!banner || banner.id !== defaultBanner.id) {
      throw new MenuValidationError("Homepage banner details are invalid.");
    }

    const normalized = { id: defaultBanner.id };
    for (const [field, maxLength] of Object.entries(bannerTextLimits)) {
      const value = banner[field];
      if (typeof value !== "string" || value.length > maxLength) {
        throw new MenuValidationError(`Banner ${field} must be ${maxLength} characters or fewer.`);
      }
      normalized[field] = value.trim();
    }

    normalized.image = validateBannerImage(banner.image);
    return normalized;
  });
}

export function normalizeMenuContent(body, currentMenu) {
  if (!Array.isArray(body?.menuDays) || !body?.settings || typeof body.settings !== "object") {
    throw new MenuValidationError("Menu days and settings are required.");
  }

  const currentSettings = currentMenu.settings || {};
  const incomingSettings = body.settings;

  return {
    settings: {
      restaurantName: incomingSettings.restaurantName || currentSettings.restaurantName || "Bhancha 6",
      location: incomingSettings.location || currentSettings.location || "Sanepa, Lalitpur, Nepal",
      pickupWindow: incomingSettings.pickupWindow || currentSettings.pickupWindow || "11:30 AM - 3:00 PM",
      whatsAppNumber: incomingSettings.whatsAppNumber ?? currentSettings.whatsAppNumber ?? "",
      webhookUrl: incomingSettings.webhookUrl ?? currentSettings.webhookUrl ?? "",
      banners: normalizeBanners(incomingSettings.banners, currentSettings.banners),
    },
    menuDays: body.menuDays.map((day) => ({
      id: day.id,
      dayLabel: day.dayLabel,
      date: day.date,
      note: day.note,
      items: (Array.isArray(day.items) ? day.items : []).map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        price: Number(item.price) || 0,
        photo: item.photo || "",
      })),
    })),
  };
}
