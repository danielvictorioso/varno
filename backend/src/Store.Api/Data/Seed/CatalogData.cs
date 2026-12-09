namespace Store.Api.Data.Seed;

public sealed record VariantSeed(string Sku, string Name, int PriceCents, int Stock, Dictionary<string, string> Options, int? CompareAtCents = null);

public sealed record ProductSeed(
    string Slug, string Name, string Tagline, string Description, string Category, string Kind,
    object Specs, object Model, int? FeaturedRank, VariantSeed[] Variants);

/// <summary>Original Varno catalog. Names are invented; none refer to real brands or models.</summary>
public static class CatalogData
{
    private static readonly Dictionary<string, string> Finishes = new()
    {
        ["steel"] = "Steel",
        ["black-pvd"] = "Black PVD",
        ["bronze"] = "Bronze",
        ["titanium"] = "Titanium",
    };

    private static string Title(string slug) =>
        string.Join(' ', slug.Split('-').Select((w, i) => i == 0 ? char.ToUpperInvariant(w[0]) + w[1..] : w));

    private static VariantSeed Watch(string sku, string finish, string dial, string strap, int price, int stock, int? compareAt = null) =>
        new(sku, $"{Finishes[finish]} / {Title(dial)} dial / {Title(strap)}", price, stock,
            new() { ["finish"] = finish, ["dial"] = dial, ["strap"] = strap }, compareAt);

    private static VariantSeed Accessory(string sku, string name, int price, int stock, Dictionary<string, string> options) =>
        new(sku, name, price, stock, options);

    /// <summary>Optional complication: chronograph (with registers 2 or 3), gmt, moonphase, small-seconds or date.</summary>
    private static object WatchModel(int caseMm, int lugMm, string bezel, string indices, string hands, string? complication = null, int? registers = null)
    {
        var model = new Dictionary<string, object>
        {
            ["type"] = "watch", ["caseDiameterMm"] = caseMm, ["lugWidthMm"] = lugMm, ["bezel"] = bezel, ["indices"] = indices, ["hands"] = hands,
        };
        if (complication is not null)
        {
            model["complication"] = complication;
        }

        if (registers is not null)
        {
            model["registers"] = registers.Value;
        }

        return model;
    }

    private static object WatchSpecs(int caseMm, int lugMm, string movement, int waterM, string material, string crystal) =>
        new { caseSizeMm = caseMm, lugWidthMm = lugMm, movement, waterResistanceM = waterM, material, crystal };

    private static readonly ProductSeed[] Original =
    [
        new("harbor-39", "Harbor 39", "The everyday automatic, cut to 39 mm.",
            "A three-hand automatic with a brushed case, a slim profile and a dial that stays easy to read in any light. The Harbor is the watch most owners wear daily and stop thinking about.",
            "watches", "watch", WatchSpecs(39, 20, "Automatic", 100, "Steel", "Sapphire"), WatchModel(39, 20, "smooth", "baton", "sword"), 1,
            [
                Watch("harbor-39-steel-slate", "steel", "slate", "black-leather", 89000, 12),
                Watch("harbor-39-steel-ivory", "steel", "ivory", "tan-leather", 89000, 1),
                Watch("harbor-39-pvd-black", "black-pvd", "black", "black-leather", 96000, 8),
            ]),
        new("meridian-gmt", "Meridian GMT", "Two time zones, one quiet dial.",
            "A traveller's watch with an independent hour hand and a 24-hour bezel. Titanium keeps it light on the wrist through long flights.",
            "watches", "watch", WatchSpecs(40, 20, "Automatic GMT", 100, "Titanium", "Sapphire"), WatchModel(40, 20, "bidirectional-24h", "baton", "sword", "gmt"), 2,
            [
                Watch("meridian-gmt-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 145000, 6),
                Watch("meridian-gmt-steel-midnight", "steel", "midnight", "steel-bracelet", 138000, 9),
            ]),
        new("tidewater-200", "Tidewater 200", "A 200 m diver that works at a desk too.",
            "A purposeful diver with a unidirectional bezel, screw-down crown and lume that holds through the night. Choose rubber or canvas for the water, steel for everything else.",
            "watches", "watch", WatchSpecs(41, 20, "Automatic", 200, "Steel", "Sapphire"), WatchModel(41, 20, "unidirectional-120", "dot", "mercedes"), 3,
            [
                Watch("tidewater-200-steel-black", "steel", "black", "rubber", 118000, 14),
                Watch("tidewater-200-pvd-black", "black-pvd", "black", "rubber", 124000, 7),
                Watch("tidewater-200-bronze-forest", "bronze", "forest", "canvas", 132000, 0),
            ]),
        new("atlas-field-38", "Atlas Field 38", "Built for trails, quiet enough for dinner.",
            "A compact field watch with a matte dial, bold numerals and a case sized to disappear under a sleeve.",
            "watches", "watch", WatchSpecs(38, 20, "Automatic", 100, "Steel", "Sapphire"), WatchModel(38, 20, "smooth", "arabic", "broad-arrow"), null,
            [
                Watch("atlas-field-38-steel-sand", "steel", "sand", "olive-canvas", 62000, 18),
                Watch("atlas-field-38-steel-olive", "steel", "olive", "olive-canvas", 62000, 10),
                Watch("atlas-field-38-pvd-black", "black-pvd", "black", "black-canvas", 68000, 5),
            ]),
        new("cinder-chrono", "Cinder Chrono", "A two-register chronograph in featherweight titanium.",
            "A mechanical chronograph with crisp pushers and a tachymeter scale. Titanium and a stepped case keep the weight under 80 grams.",
            "watches", "watch", WatchSpecs(41, 20, "Automatic chronograph", 100, "Titanium", "Sapphire"), WatchModel(41, 20, "tachymeter", "baton", "sword", "chronograph", 2), 4,
            [
                Watch("cinder-chrono-titanium-ash", "titanium", "ash", "grey-leather", 129000, 7),
                Watch("cinder-chrono-pvd-black", "black-pvd", "black", "black-leather", 135000, 4),
            ]),
        new("lumen-dress-36", "Lumen Dress 36", "Thin, polished, and gone from the wrist by mid-afternoon in the best way.",
            "A 36 mm dress watch with a domed crystal, a fine sunray dial and a case only 8.5 mm thick.",
            "watches", "watch", WatchSpecs(36, 18, "Automatic", 50, "Steel", "Sapphire"), WatchModel(36, 18, "smooth", "baton", "dauphine"), null,
            [
                Watch("lumen-dress-36-steel-ivory", "steel", "ivory", "tan-leather", 42000, 20),
                Watch("lumen-dress-36-bronze-champagne", "bronze", "champagne", "brown-leather", 46000, 11),
                Watch("lumen-dress-36-steel-slate", "steel", "slate", "black-leather", 42000, 15),
            ]),
        new("foundry-40", "Foundry 40", "Industrial lines with a hand-finished edge.",
            "A 40 mm everyday watch with a faceted bezel and a layered dial. Four finishes, one case, one steady rhythm.",
            "watches", "watch", WatchSpecs(40, 20, "Automatic", 100, "Steel", "Sapphire"), WatchModel(40, 20, "faceted", "block", "skeleton-sword"), null,
            [
                Watch("foundry-40-steel-slate", "steel", "slate", "steel-bracelet", 74000, 16),
                Watch("foundry-40-pvd-black", "black-pvd", "black", "black-leather", 79000, 9),
                Watch("foundry-40-bronze-umber", "bronze", "umber", "brown-leather", 82000, 6),
                Watch("foundry-40-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 88000, 5),
            ]),
        new("vesper-moonphase", "Vesper Moonphase", "A moon you can set by the week.",
            "A moonphase complication with an aventurine-style night sky disc and a calendar window. Unhurried, a little romantic.",
            "watches", "watch", WatchSpecs(39, 20, "Automatic moonphase", 50, "Steel", "Sapphire"), WatchModel(39, 20, "smooth", "roman", "leaf", "moonphase"), 5,
            [
                Watch("vesper-moonphase-steel-midnight", "steel", "midnight", "navy-leather", 98000, 8),
                Watch("vesper-moonphase-bronze-ivory", "bronze", "ivory", "brown-leather", 105000, 5),
            ]),

        new("tanner-leather-strap", "Tanner Leather Strap", "Vegetable-tanned, hand-stitched, soft within a week.",
            "A full-grain leather strap with a padded edge and quick-release spring bars. Fits 18, 20 and 22 mm lugs.",
            "straps", "strap", new { widthMm = 20, material = "Full-grain leather", quickRelease = true, widths = new[] { 18, 20, 22 } },
            new { type = "strap", lugWidthMm = 20, material = "leather", stitching = "contrast" }, null,
            [
                Accessory("tanner-strap-black", "Black leather, 20 mm", 8800, 22, new() { ["strap"] = "black-leather", ["lugWidthMm"] = "20" }),
                Accessory("tanner-strap-tan", "Tan leather, 20 mm", 8800, 17, new() { ["strap"] = "tan-leather", ["lugWidthMm"] = "20" }),
                Accessory("tanner-strap-brown", "Brown leather, 22 mm", 11500, 9, new() { ["strap"] = "brown-leather", ["lugWidthMm"] = "22" }),
            ]),
        new("weave-nato-strap", "Weave NATO Strap", "Woven nylon that dries fast and wears forever.",
            "A one-piece woven nylon strap with brushed steel keepers. Light, tough and easy to swap.",
            "straps", "strap", new { widthMm = 20, material = "Woven nylon", hardware = "Brushed steel", widths = new[] { 20, 22 } },
            new { type = "strap", lugWidthMm = 20, material = "nylon", stitching = "none" }, null,
            [
                Accessory("weave-nato-olive", "Olive nylon, 20 mm", 4500, 25, new() { ["strap"] = "olive-nylon", ["lugWidthMm"] = "20" }),
                Accessory("weave-nato-navy", "Navy nylon, 20 mm", 4500, 19, new() { ["strap"] = "navy-nylon", ["lugWidthMm"] = "20" }),
                Accessory("weave-nato-grey", "Grey nylon, 22 mm", 5500, 12, new() { ["strap"] = "grey-nylon", ["lugWidthMm"] = "22" }),
            ]),
        new("link-bracelet", "Link Bracelet", "Five-link steel bracelet with a tool-free clasp.",
            "A solid-link bracelet with a milled clasp and half-link adjustment. Tapers from 20 mm to 16 mm.",
            "straps", "strap", new { widthMm = 20, material = "Solid links", clasp = "Milled folding clasp", widths = new[] { 20 } },
            new { type = "strap", lugWidthMm = 20, material = "metal", stitching = "none" }, null,
            [
                Accessory("link-bracelet-steel", "Steel bracelet", 12000, 14, new() { ["finish"] = "steel", ["lugWidthMm"] = "20" }),
                Accessory("link-bracelet-titanium", "Titanium bracelet", 14000, 8, new() { ["finish"] = "titanium", ["lugWidthMm"] = "20" }),
                Accessory("link-bracelet-pvd", "Black PVD bracelet", 13500, 6, new() { ["finish"] = "black-pvd", ["lugWidthMm"] = "20" }),
            ]),

        new("voyager-watch-roll", "Voyager Watch Roll", "Three watches, one pocket of the carry-on.",
            "A waxed canvas roll with three padded slots and a leather tie. Protects the crystals, folds flat.",
            "cases-leather", "case", new { material = "Waxed canvas and leather", slots = 3 },
            new { type = "case", shape = "roll", slots = 3 }, null,
            [
                Accessory("voyager-roll-charcoal", "Charcoal canvas", 6500, 15, new() { ["finish"] = "charcoal" }),
                Accessory("voyager-roll-olive", "Olive canvas", 6500, 11, new() { ["finish"] = "olive" }),
            ]),
        new("walnut-display-box", "Walnut Display Box", "A solid walnut box for six watches.",
            "A hand-finished walnut box with a glass lid, six cushions and a felt-lined drawer.",
            "cases-leather", "case", new { material = "Solid walnut", slots = 6, lid = "Glass" },
            new { type = "case", shape = "box", slots = 6 }, null,
            [
                Accessory("walnut-box-natural", "Natural walnut", 18500, 7, new() { ["finish"] = "natural" }),
                Accessory("walnut-box-dark", "Dark walnut", 24000, 5, new() { ["finish"] = "dark" }),
            ]),
        new("slim-card-wallet", "Slim Card Wallet", "Four cards, folded cash, no bulk.",
            "A minimal wallet cut from a single piece of vegetable-tanned leather. It darkens beautifully with use.",
            "cases-leather", "leather", new { material = "Vegetable-tanned leather", cardSlots = 4 },
            new { type = "leather", shape = "wallet", slots = 4 }, null,
            [
                Accessory("slim-wallet-black", "Black leather", 6500, 24, new() { ["strap"] = "black-leather" }),
                Accessory("slim-wallet-tan", "Tan leather", 6500, 18, new() { ["strap"] = "tan-leather" }),
                Accessory("slim-wallet-brown", "Brown leather, with coin pocket", 8900, 10, new() { ["strap"] = "brown-leather" }),
            ]),
    ];

    /// <summary>Sprint 3 additions: 8 watches, 5 straps and 5 cases or leather goods.</summary>
    private static readonly ProductSeed[] Additional =
    [
        new("kestrel-pilot-41", "Kestrel Pilot 41", "A clear dial and a wide strap for long days in the air.",
            "A 41 mm pilot's watch with large arabic numerals, a matte dial and a 22 mm lug width that suits heavy straps. The crown is oversized for use with gloves.",
            "watches", "watch", WatchSpecs(41, 22, "Automatic", 100, "Steel", "Sapphire"), WatchModel(41, 22, "smooth", "arabic", "broad-arrow"), null,
            [
                Watch("kestrel-pilot-41-steel-black", "steel", "black", "black-leather", 79000, 10, 86000),
                Watch("kestrel-pilot-41-steel-slate", "steel", "slate", "grey-leather", 79000, 7, 86000),
                Watch("kestrel-pilot-41-pvd-black", "black-pvd", "black", "black-canvas", 84000, 4),
            ]),
        new("sable-dress-34", "Sable Dress 34", "A small, flat watch for a cuff.",
            "A 34 mm dress watch with a fine sunray dial, slim dauphine hands and a case just over 7 mm thick. It sits under a shirt sleeve without catching.",
            "watches", "watch", WatchSpecs(34, 18, "Automatic", 30, "Steel", "Sapphire"), WatchModel(34, 18, "smooth", "roman", "dauphine"), null,
            [
                Watch("sable-dress-34-steel-ivory", "steel", "ivory", "tan-leather", 38000, 14),
                Watch("sable-dress-34-bronze-champagne", "bronze", "champagne", "brown-leather", 42000, 9),
            ]),
        new("quarry-42", "Quarry 42", "A faceted titanium case with presence and very little weight.",
            "A 42 mm titanium watch with a faceted bezel, a block-numeral dial and a skeletonised hand set. It weighs about 70 grams on the bracelet.",
            "watches", "watch", WatchSpecs(42, 22, "Automatic", 100, "Titanium", "Sapphire"), WatchModel(42, 22, "faceted", "block", "skeleton-sword"), null,
            [
                Watch("quarry-42-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 112000, 5, 119000),
                Watch("quarry-42-titanium-ash", "titanium", "ash", "grey-leather", 104000, 6),
                Watch("quarry-42-pvd-black", "black-pvd", "black", "rubber", 108000, 0),
            ]),
        new("brine-diver-300", "Brine Diver 300", "Rated to 300 m, on a 22 mm lug.",
            "A 43 mm diver with a unidirectional bezel, a screw-down crown and a rubber strap that follows the wrist. Built for salt water and rinsed in fresh.",
            "watches", "watch", WatchSpecs(43, 22, "Automatic", 300, "Steel", "Sapphire"), WatchModel(43, 22, "unidirectional-120", "dot", "mercedes"), null,
            [
                Watch("brine-diver-300-steel-black", "steel", "black", "rubber", 139000, 8),
                Watch("brine-diver-300-steel-midnight", "steel", "midnight", "steel-bracelet", 145000, 5),
                Watch("brine-diver-300-pvd-black", "black-pvd", "black", "rubber", 145000, 3),
            ]),
        new("orchard-field-36", "Orchard Field 36", "A small field watch in muted colours.",
            "A 36 mm field watch with a matte dial, bold numerals and an 18 mm lug width. The canvas strap that ships with it is washable.",
            "watches", "watch", WatchSpecs(36, 18, "Automatic", 100, "Steel", "Sapphire"), WatchModel(36, 18, "smooth", "arabic", "broad-arrow"), null,
            [
                Watch("orchard-field-36-steel-sand", "steel", "sand", "canvas", 54000, 16, 59000),
                Watch("orchard-field-36-steel-forest", "steel", "forest", "olive-canvas", 54000, 12),
                Watch("orchard-field-36-steel-olive", "steel", "olive", "brown-leather", 56000, 8),
            ]),
        new("nocturne-date-37", "Nocturne Date 37", "A dark dial and a date window, nothing else.",
            "A 37 mm three-hand automatic with a roman-numeral dial, a quick-set date and a leaf hand set. It reads well in low light.",
            "watches", "watch", WatchSpecs(37, 20, "Automatic", 50, "Steel", "Sapphire"), WatchModel(37, 20, "smooth", "roman", "leaf", "date"), null,
            [
                Watch("nocturne-date-37-steel-midnight", "steel", "midnight", "navy-leather", 68000, 9),
                Watch("nocturne-date-37-steel-black", "steel", "black", "black-leather", 68000, 11),
                Watch("nocturne-date-37-bronze-umber", "bronze", "umber", "brown-leather", 73000, 4),
                Watch("nocturne-date-37-pvd-graphite", "black-pvd", "graphite", "black-leather", 72000, 6),
            ]),
        new("plume-open-40", "Plume Open 40", "An open dial that shows the balance at work.",
            "A 40 mm automatic with a partly open dial, a faceted bezel and skeleton hands. The movement is visible through the dial and through the case back.",
            "watches", "watch", WatchSpecs(40, 20, "Automatic open-heart", 50, "Steel", "Sapphire"), WatchModel(40, 20, "faceted", "block", "skeleton-sword"), null,
            [
                Watch("plume-open-40-steel-slate", "steel", "slate", "black-leather", 96000, 6),
                Watch("plume-open-40-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 109000, 3),
            ]),
        new("ledger-chrono-39", "Ledger Chrono 39", "A compact chronograph with a tachymeter scale.",
            "A 39 mm chronograph with two registers, a tachymeter bezel and a steel case. It is sized for smaller wrists that still want pushers.",
            "watches", "watch", WatchSpecs(39, 20, "Automatic chronograph", 100, "Steel", "Sapphire"), WatchModel(39, 20, "tachymeter", "baton", "sword", "chronograph", 2), null,
            [
                Watch("ledger-chrono-39-steel-ivory", "steel", "ivory", "tan-leather", 118000, 5),
                Watch("ledger-chrono-39-steel-ash", "steel", "ash", "grey-leather", 118000, 7),
                Watch("ledger-chrono-39-bronze-umber", "bronze", "umber", "brown-leather", 126000, 2),
            ]),

        new("fennel-leather-strap", "Fennel Leather Strap", "A narrow strap for small cases.",
            "A vegetable-tanned leather strap, 18 mm at the lugs, with quick-release spring bars and a tapered tail.",
            "straps", "strap", new { widthMm = 18, material = "Vegetable-tanned leather", quickRelease = true },
            new { type = "strap", lugWidthMm = 18, material = "leather", stitching = "contrast" }, null,
            [
                Accessory("fennel-strap-tan", "Tan leather, 18 mm", 7800, 18, new() { ["strap"] = "tan-leather", ["lugWidthMm"] = "18" }),
                Accessory("fennel-strap-brown", "Brown leather, 18 mm", 7800, 14, new() { ["strap"] = "brown-leather", ["lugWidthMm"] = "18" }),
                Accessory("fennel-strap-black", "Black leather, 18 mm", 7800, 20, new() { ["strap"] = "black-leather", ["lugWidthMm"] = "18" }),
            ]),
        new("quill-leather-strap", "Quill Leather Strap", "Smooth calf in three colours, 20 mm.",
            "A smooth calfskin strap with a thin padded edge and a steel buckle. It suits dress and everyday watches with a 20 mm lug width.",
            "straps", "strap", new { widthMm = 20, material = "Calfskin", hardware = "Brushed steel buckle", quickRelease = true },
            new { type = "strap", lugWidthMm = 20, material = "leather", stitching = "none" }, null,
            [
                Accessory("quill-strap-navy", "Navy calf, 20 mm", 9500, 12, new() { ["strap"] = "navy-leather", ["lugWidthMm"] = "20" }),
                Accessory("quill-strap-grey", "Grey calf, 20 mm", 9500, 9, new() { ["strap"] = "grey-leather", ["lugWidthMm"] = "20" }),
                Accessory("quill-strap-black", "Black calf, 20 mm", 9500, 16, new() { ["strap"] = "black-leather", ["lugWidthMm"] = "20" }),
            ]),
        new("ridge-rubber-strap", "Ridge Rubber Strap", "A ribbed rubber strap for water, 22 mm.",
            "A molded rubber strap with a ribbed profile and a stainless buckle. It dries fast and does not hold smells.",
            "straps", "strap", new { widthMm = 22, material = "Molded rubber", hardware = "Brushed steel buckle", quickRelease = true },
            new { type = "strap", lugWidthMm = 22, material = "leather", stitching = "none" }, null,
            [
                Accessory("ridge-strap-black", "Black rubber, 22 mm", 6900, 22, new() { ["strap"] = "rubber", ["lugWidthMm"] = "22" }),
                Accessory("ridge-strap-black-long", "Black rubber, 22 mm, long", 7400, 10, new() { ["strap"] = "rubber", ["lugWidthMm"] = "22" }),
            ]),
        new("courier-canvas-strap", "Courier Canvas Strap", "Heavy canvas with steel hardware, 22 mm.",
            "A woven canvas strap with a stitched keeper and steel hardware. It softens with wear and can go in the wash.",
            "straps", "strap", new { widthMm = 22, material = "Woven canvas", hardware = "Brushed steel" },
            new { type = "strap", lugWidthMm = 22, material = "nylon", stitching = "none" }, null,
            [
                Accessory("courier-strap-olive", "Olive canvas, 22 mm", 5800, 17, new() { ["strap"] = "olive-canvas", ["lugWidthMm"] = "22" }),
                Accessory("courier-strap-sand", "Natural canvas, 22 mm", 5800, 13, new() { ["strap"] = "canvas", ["lugWidthMm"] = "22" }),
                Accessory("courier-strap-black", "Black canvas, 22 mm", 5800, 21, new() { ["strap"] = "black-canvas", ["lugWidthMm"] = "22" }),
            ]),
        new("rivet-bracelet", "Rivet Bracelet", "A riveted three-link bracelet, 18 mm.",
            "A stainless steel bracelet with riveted links, a folding clasp and screw-in adjustment. It tapers to 14 mm at the clasp.",
            "straps", "strap", new { widthMm = 18, material = "Riveted links", clasp = "Folding clasp" },
            new { type = "strap", lugWidthMm = 18, material = "metal", stitching = "none" }, null,
            [
                Accessory("rivet-bracelet-steel", "Steel bracelet, 18 mm", 13500, 9, new() { ["finish"] = "steel", ["lugWidthMm"] = "18" }),
                Accessory("rivet-bracelet-titanium", "Titanium bracelet, 18 mm", 15500, 5, new() { ["finish"] = "titanium", ["lugWidthMm"] = "18" }),
            ]),

        new("dock-single-case", "Dock Single Case", "One watch, one padded pocket.",
            "A zip case in waxed canvas with a single padded cushion. It fits a jacket pocket or the side of a bag.",
            "cases-leather", "case", new { material = "Waxed canvas", slots = 1 },
            new { type = "case", shape = "roll", slots = 1 }, null,
            [
                Accessory("dock-case-charcoal", "Charcoal canvas", 4500, 20, new() { ["finish"] = "charcoal" }),
                Accessory("dock-case-olive", "Olive canvas", 4500, 16, new() { ["finish"] = "olive" }),
            ]),
        new("bureau-glass-box", "Bureau Glass Box", "Four watches on a desk, under glass.",
            "A beech and walnut box with a glass lid and four removable cushions. It is sized for a desk or a shelf.",
            "cases-leather", "case", new { material = "Walnut and beech", slots = 4, lid = "Glass" },
            new { type = "case", shape = "box", slots = 4 }, null,
            [
                Accessory("bureau-box-natural", "Natural", 14500, 8, new() { ["finish"] = "natural" }),
                Accessory("bureau-box-dark", "Dark", 16500, 6, new() { ["finish"] = "dark" }),
            ]),
        new("tern-card-holder", "Tern Card Holder", "Three cards in a folded sleeve.",
            "A card holder cut from one piece of vegetable-tanned leather, with three slots and a center pocket for folded notes.",
            "cases-leather", "leather", new { material = "Vegetable-tanned leather", cardSlots = 3 },
            new { type = "leather", shape = "wallet", slots = 3 }, null,
            [
                Accessory("tern-holder-black", "Black leather", 5500, 22, new() { ["strap"] = "black-leather" }),
                Accessory("tern-holder-tan", "Tan leather", 5500, 19, new() { ["strap"] = "tan-leather" }),
            ]),
        new("pass-travel-wallet", "Pass Travel Wallet", "Passport, cards and a pen in one fold.",
            "A leather travel wallet with a passport sleeve, four card slots and a pen loop. The edges are painted by hand.",
            "cases-leather", "leather", new { material = "Full-grain leather", cardSlots = 4, passport = true },
            new { type = "leather", shape = "wallet", slots = 4 }, null,
            [
                Accessory("pass-wallet-brown", "Brown leather", 11500, 11, new() { ["strap"] = "brown-leather" }),
                Accessory("pass-wallet-black", "Black leather", 11500, 13, new() { ["strap"] = "black-leather" }),
                Accessory("pass-wallet-navy", "Navy leather", 12500, 7, new() { ["strap"] = "navy-leather" }),
            ]),
        new("cradle-duo-roll", "Cradle Duo Roll", "Two watches, rolled flat.",
            "A leather roll with two padded slots and a tie closure. It is a smaller sibling of the Voyager roll for shorter trips.",
            "cases-leather", "case", new { material = "Leather", slots = 2 },
            new { type = "case", shape = "roll", slots = 2 }, null,
            [
                Accessory("cradle-roll-dark", "Dark leather", 9500, 10, new() { ["finish"] = "dark" }),
                Accessory("cradle-roll-natural", "Natural leather", 9500, 12, new() { ["finish"] = "natural" }),
            ]),
    ];

    public static readonly ProductSeed[] Products = [.. Original, .. Additional];

    public static readonly CollectionSeed[] Collections =
    [
        new("field-notes", "Field notes", "Practical watches and straps for trails, commutes and long days outside.", "atlas-field-38", 1,
            ["atlas-field-38", "orchard-field-36", "kestrel-pilot-41", "quarry-42", "courier-canvas-strap", "weave-nato-strap", "tanner-leather-strap"],
            [
                "A field watch is built to be read at a glance and left alone. The dial is matte, the numerals are large and the case has no sharp edges to catch on a sleeve. This collection gathers the pieces we reach for when the day involves walking.",
                "The Atlas and the Orchard share a design but not a size: 38 mm and 36 mm, with 20 mm and 18 mm lugs. The Kestrel is the larger option at 41 mm, with a 22 mm lug that takes a heavy strap. The Quarry is titanium and faceted, and it is here for those who want a lighter case.",
                "Straps matter as much as the watch outdoors. The canvas and nylon straps dry quickly and can be washed. The leather strap is softer and is better suited to dry days.",
                "Every watch in the collection shows its lug width on the page, so you can check a strap before you order it.",
            ]),
        new("salt-and-steel", "Salt and steel", "Divers and sealed steel cases for water, rinsed in fresh afterwards.", "brine-diver-300", 2,
            ["brine-diver-300", "tidewater-200", "harbor-39", "ridge-rubber-strap", "link-bracelet", "rivet-bracelet"],
            [
                "Water is hard on watches in small ways. Salt dries in the crown threads, sand gets under a bracelet and rubber ages in the sun. The pieces here are chosen with that in mind.",
                "The Tidewater is rated to 200 m and the Brine to 300 m. Both have a unidirectional bezel and a screw-down crown. The Harbor is rated to 100 m and is the choice if you want one watch for the beach and the office.",
                "Rubber is the usual strap for the water because it dries fast and does not hold smells. A steel bracelet is heavier but holds up well and can be adjusted by a link. We list both, in 18 mm, 20 mm and 22 mm widths.",
                "Rinse any watch in fresh water after the sea and keep the crown screwed down while you do.",
            ]),
        new("after-hours", "After hours", "Thin cases, dark dials and leather straps for the evening.", "vesper-moonphase", 3,
            ["vesper-moonphase", "nocturne-date-37", "lumen-dress-36", "sable-dress-34", "plume-open-40", "quill-leather-strap", "bureau-glass-box"],
            [
                "Dress watches are quiet by design. They are thin enough to fit under a cuff and plain enough to go with whatever you are wearing. The dials in this collection are dark or pale, and none of them has more than a date or a moon on it.",
                "The Sable at 34 mm and the Lumen at 36 mm are the smallest watches in the range, both with 18 mm lugs. The Nocturne and the Vesper are slightly larger and add a date or a moonphase. The Plume has a partly open dial for anyone who wants to see the movement.",
                "A calfskin strap in navy, grey or black finishes the look, and the Bureau box keeps the watches under glass at home.",
            ]),
        new("the-travel-kit", "The travel kit", "A GMT watch, a roll for the carry-on and a wallet that holds a passport.", "meridian-gmt", 4,
            ["meridian-gmt", "ledger-chrono-39", "voyager-watch-roll", "dock-single-case", "cradle-duo-roll", "pass-travel-wallet", "tern-card-holder"],
            [
                "Travel is mostly waiting, and the watch you take should be easy to read in a dim cabin or a bright terminal. The Meridian GMT keeps home time on a 24-hour hand while the main hands follow local time. The Ledger is a compact chronograph for timing a layover or a taxi.",
                "Watches travel better in a roll than loose in a bag. The Dock holds one, the Cradle holds two and the Voyager holds three. Each has padded slots and folds flat.",
                "The Pass wallet carries a passport, four cards and a pen. The Tern is a slim card holder for the days you carry nothing else.",
            ]),
    ];
}

public sealed record CollectionSeed(string Slug, string Title, string Dek, string HeroSlug, int SortOrder, string[] ProductSlugs, string[] Story);
