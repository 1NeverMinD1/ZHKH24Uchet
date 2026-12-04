import fs from "node:fs";
import path from "node:path";
import { displayName } from "./og-image";

const SITE_NAME = "Bindex";
const LOCALES = ["ru", "kk"];
const DEFAULT_LOCALE = "ru";
const OG_LOCALES: Record<string, string> = { ru: "ru_RU", kk: "kk_KZ" };

const INDEX_PATH =
  process.env.FRONTEND_INDEX ||
  path.join(process.cwd(), "..", "frontend", "dist", "index.html");

let cachedIndex: { mtime: number; html: string } | null = null;

export const readIndex = () => {
  const stat = fs.statSync(INDEX_PATH);
  if (!cachedIndex || cachedIndex.mtime !== stat.mtimeMs) {
    cachedIndex = {
      mtime: stat.mtimeMs,
      html: fs.readFileSync(INDEX_PATH, "utf8"),
    };
  }
  return cachedIndex.html;
};

const escapeHtml = (value: any) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const jsonLd = (data: any) => JSON.stringify(data).replace(/</g, "\\u003c");

const formatDate = (value: string) =>
  value ? value.slice(0, 10).split("-").reverse().join(".") : "";

const isoDate = (value: any) => (value ? String(value).slice(0, 10) : "");

const GENERIC_WORDS = new Set([
  "г.",
  "с.",
  "п.",
  "қ.",
  "г.а.",
  "район",
  "область",
  "кент",
  "ауданы",
  "облысы",
  "қаласы",
  "ауылы",
  "ауыл",
]);

const titleCase = (value: any) => {
  const text = String(value || "");
  if (!text || text !== text.toUpperCase()) return text;
  return text
    .toLowerCase()
    .replace(/(^|[\s,])(г|с|п|қ)\.(?=[^\s.])/g, "$1$2. ")
    .split(" ")
    .map((word) =>
      GENERIC_WORDS.has(word.replace(/,$/, ""))
        ? word
        : word.replace(
            /(^|-)([^-])/g,
            (_, sep, char) => sep + char.toUpperCase(),
          ),
    )
    .join(" ");
};

const TEXTS: Record<string, any> = {
  ru: {
    title: (name: string, bin: string) => `${name} — БИН ${bin}`,
    lead: (name: string, bin: string) => `${name}, БИН ${bin}.`,
    registered: (date: string) => `Зарегистрирована ${date}.`,
    active: "Действующая.",
    gone: (date: string) => `Выбыла из реестра ${date}.`,
    activity: (value: string) => `Вид деятельности: ${value}.`,
    location: (value: string) => `Местонахождение: ${value}.`,
    director: (value: string) => `Руководитель: ${value}.`,
    history: "История смен руководителя и адреса.",
    crumbHome: "Главная",
    crumbCompanies: "Компании",
  },
  kk: {
    title: (name: string, bin: string) => `${name} — БСН ${bin}`,
    lead: (name: string, bin: string) => `${name}, БСН ${bin}.`,
    registered: (date: string) => `${date} тіркелген.`,
    active: "Жұмыс істеп тұр.",
    gone: (date: string) => `${date} тізілімнен шықты.`,
    activity: (value: string) => `Қызмет түрі: ${value}.`,
    location: (value: string) => `Орналасқан жері: ${value}.`,
    director: (value: string) => `Басшы: ${value}.`,
    crumbHome: "Басты бет",
    crumbCompanies: "Компаниялар",
  },
};

const fitSentences = (parts: any[], max = 160) => {
  let text = "";
  for (const part of parts) {
    if (!part) continue;
    const next = text ? `${text} ${part}` : part;
    if (next.length <= max) text = next;
  }
  return text;
};

const localized = (ruValue: string, kkValue: string, locale: string) =>
  locale === "kk" ? kkValue || ruValue : ruValue || kkValue;

const companyTexts = (company: any, locale: string) => {
  const t = TEXTS[locale] || TEXTS[DEFAULT_LOCALE];
  const shortRu = displayName(company.name_ru, company.legal_form);
  const name = locale === "kk" ? company.name_kk || shortRu : shortRu;
  const activity = localized(
    company.oked_name_ru,
    company.oked_name_kk,
    locale,
  );
  const locality = titleCase(
    localized(company.locality_ru, company.locality_kk, locale),
  );

  const title = `${t.title(name, company.bin)} — ${SITE_NAME}`;
  const description = fitSentences([
    company.registration_date &&
      t.registered(formatDate(company.registration_date)),
    company.status === "gone"
      ? t.gone(formatDate(company.last_seen))
      : t.active,
    t.history,
    activity && t.activity(activity),
    locality && t.location(locality),
    company.director_name && t.director(titleCase(company.director_name)),
  ]);

  return { t, name, title, description, locality };
};

export const companyHead = ({
  company,
  locale,
  siteUrl,
  apiUrl,
}: {
  company: any;
  locale: string;
  siteUrl: string;
  apiUrl: string;
}) => {
  const { t, name, title, description, locality } = companyTexts(
    company,
    locale,
  );

  const urlOf = (code: string) => `${siteUrl}/${code}/company/${company.slug}`;
  const url = urlOf(locale);
  const image = `${apiUrl}/og/company/${company.slug_code}.png?v=5`;

  const organization: any = {
    "@type": "Organization",
    "@id": `${url}#organization`,
    name,
    legalName: company.name_ru || name,
    url,
    taxID: company.bin,
    identifier: {
      "@type": "PropertyValue",
      propertyID: "BIN",
      value: company.bin,
    },
    address: {
      "@type": "PostalAddress",
      addressCountry: "KZ",
      ...(locality ? { addressLocality: locality } : {}),
    },
  };
  if (company.registration_date) {
    organization.foundingDate = isoDate(company.registration_date);
  }
  if (company.status === "gone" && company.last_seen) {
    organization.dissolutionDate = isoDate(company.last_seen);
  }

  const breadcrumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: t.crumbHome,
        item: `${siteUrl}/${locale}`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: t.crumbCompanies,
        item: `${siteUrl}/${locale}/companies`,
      },
      { "@type": "ListItem", position: 3, name, item: url },
    ],
  };

  const tags = [
    `<title data-ssr>${escapeHtml(title)}</title>`,
    `<meta data-ssr name="description" content="${escapeHtml(description)}" />`,
    `<meta data-ssr name="robots" content="index, follow" />`,
    `<link data-ssr rel="canonical" href="${escapeHtml(url)}" />`,
    ...LOCALES.map(
      (code) =>
        `<link data-ssr rel="alternate" hreflang="${code}" href="${escapeHtml(urlOf(code))}" />`,
    ),
    `<link data-ssr rel="alternate" hreflang="x-default" href="${escapeHtml(urlOf(DEFAULT_LOCALE))}" />`,
    `<meta data-ssr property="og:type" content="website" />`,
    `<meta data-ssr property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
    `<meta data-ssr property="og:title" content="${escapeHtml(title)}" />`,
    `<meta data-ssr property="og:description" content="${escapeHtml(description)}" />`,
    `<meta data-ssr property="og:url" content="${escapeHtml(url)}" />`,
    `<meta data-ssr property="og:image" content="${escapeHtml(image)}" />`,
    `<meta data-ssr property="og:image:width" content="1200" />`,
    `<meta data-ssr property="og:image:height" content="630" />`,
    `<meta data-ssr property="og:locale" content="${OG_LOCALES[locale] || OG_LOCALES.ru}" />`,
    ...LOCALES.filter((code) => code !== locale).map(
      (code) =>
        `<meta data-ssr property="og:locale:alternate" content="${OG_LOCALES[code]}" />`,
    ),
    `<meta data-ssr name="twitter:card" content="summary_large_image" />`,
    `<meta data-ssr name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta data-ssr name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta data-ssr name="twitter:image" content="${escapeHtml(image)}" />`,
    `<script data-ssr type="application/ld+json">${jsonLd({
      "@context": "https://schema.org",
      "@graph": [organization, breadcrumbs],
    })}</script>`,
  ];

  return tags.join("\n    ");
};

export const companyBody = ({
  company,
  locale,
}: {
  company: any;
  locale: string;
}) => {
  const { name, description } = companyTexts(company, locale);
  return `<main><h1>${escapeHtml(name)}</h1><p>${escapeHtml(description)}</p></main>`;
};

const FORM_NAMES: Record<string, Record<string, string>> = {
  ru: {
    too: "ТОО",
    ao: "АО",
    osi: "ОСИ",
    ksk: "КСК",
    coop: "Кооперативы",
    partnership: "Прочие товарищества",
    gov_institution: "Госучреждения",
    gov_enterprise: "Госпредприятия",
    association: "Общественные объединения и ассоциации",
    lawyers: "Адвокатские образования",
    religious: "Религиозные объединения",
    fund: "Фонды",
    institution: "Частные учреждения",
    aifc: "Компании МФЦА",
    branch: "Филиалы и представительства",
    other: "Прочие",
  },
  kk: {
    too: "ЖШС",
    ao: "АҚ",
    osi: "МИБ",
    ksk: "ПИК",
    coop: "Кооперативтер",
    partnership: "Басқа серіктестіктер",
    gov_institution: "Мемлекеттік мекемелер",
    gov_enterprise: "Мемлекеттік кәсіпорындар",
    association: "Қоғамдық бірлестіктер мен қауымдастықтар",
    lawyers: "Адвокаттық кеңселер мен алқалар",
    religious: "Діни бірлестіктер",
    fund: "Қорлар",
    institution: "Жеке мекемелер",
    aifc: "АХҚО компаниялары",
    branch: "Филиалдар мен өкілдіктер",
    other: "Басқалар",
  },
};

const PAGE_TEXTS: Record<string, any> = {
  ru: {
    home: {
      title: "Проверка компаний Казахстана по БИН и названию",
      description:
        "Сведения о компаниях Казахстана: БИН, руководитель, адрес, вид деятельности и история изменений по данным реестра юридических лиц.",
    },
    companies: {
      title: "Каталог компаний Казахстана",
      description:
        "Каталог компаний Казахстана с фильтрами по региону, форме собственности, виду деятельности и размеру.",
    },
    catalog: {
      title: "Каталог компаний Казахстана по алфавиту",
      description:
        "Все компании Казахстана по алфавиту и по форме собственности.",
    },
    stats: {
      title: "Статистика реестра компаний Казахстана",
      description:
        "Сколько компаний в Казахстане регистрируется, закрывается и меняет руководителя и адрес каждый месяц.",
    },
    letter: (letter: string, page: number) =>
      `Компании на букву «${letter}»${page > 1 ? `, страница ${page}` : ""}`,
    form: (form: string, page: number) =>
      `Компании: ${FORM_NAMES.ru[form] || form}${page > 1 ? `, страница ${page}` : ""}`,
    address: {
      title: (address: string) => `Адрес: ${address}`,
      description: (address: string, now: number, ever: number) =>
        `По адресу ${address} сейчас зарегистрировано компаний: ${now}. За всё время: ${ever}.`,
    },
    notFound: "Страница не найдена",
  },
  kk: {
    home: {
      title: "Қазақстан компанияларын БСН және атауы бойынша тексеру",
      description:
        "Қазақстан компаниялары туралы мәліметтер: БСН, басшы, мекенжай, қызмет түрі және заңды тұлғалар тізілімі бойынша өзгерістер тарихы.",
    },
    companies: {
      title: "Қазақстан компанияларының каталогы",
      description:
        "Қазақстан компанияларының өңір, меншік нысаны, қызмет түрі және көлемі бойынша сүзгілері бар каталогы.",
    },
    catalog: {
      title: "Қазақстан компанияларының әліпби бойынша каталогы",
      description:
        "Қазақстанның барлық компаниялары әліпби және меншік нысаны бойынша.",
    },
    stats: {
      title: "Қазақстан компаниялары тізілімінің статистикасы",
      description:
        "Қазақстанда ай сайын қанша компания тіркеледі, жабылады, басшысы мен мекенжайын ауыстырады.",
    },
    letter: (letter: string, page: number) =>
      `«${letter}» әрпінен басталатын компаниялар${page > 1 ? `, ${page}-бет` : ""}`,
    form: (form: string, page: number) =>
      `Компаниялар: ${FORM_NAMES.kk[form] || form}${page > 1 ? `, ${page}-бет` : ""}`,
    address: {
      title: (address: string) => `Мекенжай: ${address}`,
      description: (address: string, now: number, ever: number) =>
        `${address} мекенжайында қазір тіркелген компаниялар: ${now}. Барлық уақытта: ${ever}.`,
    },
    notFound: "Бет табылмады",
  },
};

export const pageTexts = (locale: string) =>
  PAGE_TEXTS[locale] || PAGE_TEXTS[DEFAULT_LOCALE];

export const websiteLd = (siteUrl: string, locale: string) => ({
  "@type": "WebSite",
  name: SITE_NAME,
  url: `${siteUrl}/${locale}`,
  inLanguage: locale,
  potentialAction: {
    "@type": "SearchAction",
    target: `${siteUrl}/${locale}/search?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
});

export const pageHead = ({
  locale,
  siteUrl,
  path,
  title,
  description,
  index,
  ld,
}: {
  locale: string;
  siteUrl: string;
  path: string;
  title: string;
  description?: string;
  index: boolean;
  ld?: any;
}) => {
  const urlOf = (code: string) => `${siteUrl}/${code}${path}`;
  const url = urlOf(locale);
  const fullTitle = `${title} — ${SITE_NAME}`;
  const tags = [
    `<title data-ssr>${escapeHtml(fullTitle)}</title>`,
    `<meta data-ssr name="robots" content="${index ? "index, follow" : "noindex, follow"}" />`,
  ];
  if (description) {
    tags.push(
      `<meta data-ssr name="description" content="${escapeHtml(description)}" />`,
    );
  }
  if (index) {
    tags.push(
      `<link data-ssr rel="canonical" href="${escapeHtml(url)}" />`,
      ...LOCALES.map(
        (code) =>
          `<link data-ssr rel="alternate" hreflang="${code}" href="${escapeHtml(urlOf(code))}" />`,
      ),
      `<link data-ssr rel="alternate" hreflang="x-default" href="${escapeHtml(urlOf(DEFAULT_LOCALE))}" />`,
      `<meta data-ssr property="og:type" content="website" />`,
      `<meta data-ssr property="og:site_name" content="${escapeHtml(SITE_NAME)}" />`,
      `<meta data-ssr property="og:title" content="${escapeHtml(fullTitle)}" />`,
      `<meta data-ssr property="og:url" content="${escapeHtml(url)}" />`,
      `<meta data-ssr property="og:locale" content="${OG_LOCALES[locale] || OG_LOCALES.ru}" />`,
    );
    if (description) {
      tags.push(
        `<meta data-ssr property="og:description" content="${escapeHtml(description)}" />`,
      );
    }
    if (ld) {
      tags.push(
        `<script data-ssr type="application/ld+json">${jsonLd({
          "@context": "https://schema.org",
          ...ld,
        })}</script>`,
      );
    }
  }
  return tags.join("\n    ");
};

export const pageBody = (title: string, description = "") =>
  `<main><h1>${escapeHtml(title)}</h1>${
    description ? `<p>${escapeHtml(description)}</p>` : ""
  }</main>`;

export const notFoundHead = () =>
  `<meta data-ssr name="robots" content="noindex, follow" />`;

export const injectHead = (
  html: string,
  head: string,
  locale: string,
  body = "",
) => {
  let out = html
    .replace(/<html lang="[^"]*">/, `<html lang="${locale}">`)
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .replace(/<meta\s+name="(description|robots)"[^>]*>/gi, "")
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>/gi, "")
    .replace(/<meta\s+property="og:[^"]*"[^>]*>/gi, "")
    .replace(/<link\s+rel="(canonical|alternate)"[^>]*>/gi, "")
    .replace("</head>", `    ${head}\n  </head>`);
  if (body) {
    out = out.replace(/<div id="root"><\/div>/, `<div id="root">${body}</div>`);
  }
  return out;
};
