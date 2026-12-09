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

    private static object WatchModel(int caseMm, int lugMm, string bezel, string indices, string hands) =>
        new { type = "watch", caseDiameterMm = caseMm, lugWidthMm = lugMm, bezel, indices, hands };

    private static object WatchSpecs(int caseMm, string movement, int waterM, string material, string crystal) =>
        new { caseSizeMm = caseMm, movement, waterResistanceM = waterM, material, crystal };

    public static readonly ProductSeed[] Products =
    [
        new("harbor-39", "Harbor 39", "The everyday automatic, cut to 39 mm.",
            "A three-hand automatic with a brushed case, a slim profile and a dial that stays easy to read in any light. The Harbor is the watch most owners wear daily and stop thinking about.",
            "watches", "watch", WatchSpecs(39, "Automatic", 100, "Steel", "Sapphire"), WatchModel(39, 20, "smooth", "baton", "sword"), 1,
            [
                Watch("harbor-39-steel-slate", "steel", "slate", "black-leather", 89000, 12),
                Watch("harbor-39-steel-ivory", "steel", "ivory", "tan-leather", 89000, 1),
                Watch("harbor-39-pvd-black", "black-pvd", "black", "black-leather", 96000, 8),
            ]),
        new("meridian-gmt", "Meridian GMT", "Two time zones, one quiet dial.",
            "A traveller's watch with an independent hour hand and a 24-hour bezel. Titanium keeps it light on the wrist through long flights.",
            "watches", "watch", WatchSpecs(40, "Automatic GMT", 100, "Titanium", "Sapphire"), WatchModel(40, 20, "bidirectional-24h", "baton", "sword"), 2,
            [
                Watch("meridian-gmt-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 145000, 6),
                Watch("meridian-gmt-steel-midnight", "steel", "midnight", "steel-bracelet", 138000, 9),
            ]),
        new("tidewater-200", "Tidewater 200", "A 200 m diver that works at a desk too.",
            "A purposeful diver with a unidirectional bezel, screw-down crown and lume that holds through the night. Choose rubber or canvas for the water, steel for everything else.",
            "watches", "watch", WatchSpecs(41, "Automatic", 200, "Steel", "Sapphire"), WatchModel(41, 20, "unidirectional-120", "dot", "mercedes"), 3,
            [
                Watch("tidewater-200-steel-black", "steel", "black", "rubber", 118000, 14),
                Watch("tidewater-200-pvd-black", "black-pvd", "black", "rubber", 124000, 7),
                Watch("tidewater-200-bronze-forest", "bronze", "forest", "canvas", 132000, 0),
            ]),
        new("atlas-field-38", "Atlas Field 38", "Built for trails, quiet enough for dinner.",
            "A compact field watch with a matte dial, bold numerals and a case sized to disappear under a sleeve.",
            "watches", "watch", WatchSpecs(38, "Automatic", 100, "Steel", "Sapphire"), WatchModel(38, 20, "smooth", "arabic", "broad-arrow"), null,
            [
                Watch("atlas-field-38-steel-sand", "steel", "sand", "olive-canvas", 62000, 18),
                Watch("atlas-field-38-steel-olive", "steel", "olive", "olive-canvas", 62000, 10),
                Watch("atlas-field-38-pvd-black", "black-pvd", "black", "black-canvas", 68000, 5),
            ]),
        new("cinder-chrono", "Cinder Chrono", "A two-register chronograph in featherweight titanium.",
            "A mechanical chronograph with crisp pushers and a tachymeter scale. Titanium and a stepped case keep the weight under 80 grams.",
            "watches", "watch", WatchSpecs(41, "Automatic chronograph", 100, "Titanium", "Sapphire"), WatchModel(41, 20, "tachymeter", "baton", "sword"), 4,
            [
                Watch("cinder-chrono-titanium-ash", "titanium", "ash", "grey-leather", 129000, 7),
                Watch("cinder-chrono-pvd-black", "black-pvd", "black", "black-leather", 135000, 4),
            ]),
        new("lumen-dress-36", "Lumen Dress 36", "Thin, polished, and gone from the wrist by mid-afternoon in the best way.",
            "A 36 mm dress watch with a domed crystal, a fine sunray dial and a case only 8.5 mm thick.",
            "watches", "watch", WatchSpecs(36, "Automatic", 50, "Steel", "Sapphire"), WatchModel(36, 18, "smooth", "baton", "dauphine"), null,
            [
                Watch("lumen-dress-36-steel-ivory", "steel", "ivory", "tan-leather", 42000, 20),
                Watch("lumen-dress-36-bronze-champagne", "bronze", "champagne", "brown-leather", 46000, 11),
                Watch("lumen-dress-36-steel-slate", "steel", "slate", "black-leather", 42000, 15),
            ]),
        new("foundry-40", "Foundry 40", "Industrial lines with a hand-finished edge.",
            "A 40 mm everyday watch with a faceted bezel and a layered dial. Four finishes, one case, one steady rhythm.",
            "watches", "watch", WatchSpecs(40, "Automatic", 100, "Steel", "Sapphire"), WatchModel(40, 20, "faceted", "block", "skeleton-sword"), null,
            [
                Watch("foundry-40-steel-slate", "steel", "slate", "steel-bracelet", 74000, 16),
                Watch("foundry-40-pvd-black", "black-pvd", "black", "black-leather", 79000, 9),
                Watch("foundry-40-bronze-umber", "bronze", "umber", "brown-leather", 82000, 6),
                Watch("foundry-40-titanium-graphite", "titanium", "graphite", "titanium-bracelet", 88000, 5),
            ]),
        new("vesper-moonphase", "Vesper Moonphase", "A moon you can set by the week.",
            "A moonphase complication with an aventurine-style night sky disc and a calendar window. Unhurried, a little romantic.",
            "watches", "watch", WatchSpecs(39, "Automatic moonphase", 50, "Steel", "Sapphire"), WatchModel(39, 20, "smooth", "roman", "leaf"), 5,
            [
                Watch("vesper-moonphase-steel-midnight", "steel", "midnight", "navy-leather", 98000, 8),
                Watch("vesper-moonphase-bronze-ivory", "bronze", "ivory", "brown-leather", 105000, 5),
            ]),

        new("tanner-leather-strap", "Tanner Leather Strap", "Vegetable-tanned, hand-stitched, soft within a week.",
            "A full-grain leather strap with a padded edge and quick-release spring bars. Fits 18, 20 and 22 mm lugs.",
            "straps", "strap", new { material = "Full-grain leather", quickRelease = true, widths = new[] { 18, 20, 22 } },
            new { type = "strap", lugWidthMm = 20, material = "leather", stitching = "contrast" }, null,
            [
                Accessory("tanner-strap-black", "Black leather, 20 mm", 8800, 22, new() { ["strap"] = "black-leather", ["lugWidthMm"] = "20" }),
                Accessory("tanner-strap-tan", "Tan leather, 20 mm", 8800, 17, new() { ["strap"] = "tan-leather", ["lugWidthMm"] = "20" }),
                Accessory("tanner-strap-brown", "Brown leather, 22 mm", 11500, 9, new() { ["strap"] = "brown-leather", ["lugWidthMm"] = "22" }),
            ]),
        new("weave-nato-strap", "Weave NATO Strap", "Woven nylon that dries fast and wears forever.",
            "A one-piece woven nylon strap with brushed steel keepers. Light, tough and easy to swap.",
            "straps", "strap", new { material = "Woven nylon", hardware = "Brushed steel", widths = new[] { 20, 22 } },
            new { type = "strap", lugWidthMm = 20, material = "nylon", stitching = "none" }, null,
            [
                Accessory("weave-nato-olive", "Olive nylon, 20 mm", 4500, 25, new() { ["strap"] = "olive-nylon", ["lugWidthMm"] = "20" }),
                Accessory("weave-nato-navy", "Navy nylon, 20 mm", 4500, 19, new() { ["strap"] = "navy-nylon", ["lugWidthMm"] = "20" }),
                Accessory("weave-nato-grey", "Grey nylon, 22 mm", 5500, 12, new() { ["strap"] = "grey-nylon", ["lugWidthMm"] = "22" }),
            ]),
        new("link-bracelet", "Link Bracelet", "Five-link steel bracelet with a tool-free clasp.",
            "A solid-link bracelet with a milled clasp and half-link adjustment. Tapers from 20 mm to 16 mm.",
            "straps", "strap", new { material = "Solid links", clasp = "Milled folding clasp", widths = new[] { 20 } },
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
}
