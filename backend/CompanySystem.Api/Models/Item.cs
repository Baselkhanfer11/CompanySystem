using System.ComponentModel.DataAnnotations.Schema;
using System.Text.Json.Serialization;
using System.ComponentModel.DataAnnotations;
using CompanySystem.Api.Services;
using CompanySystem.Api.Json;

namespace CompanySystem.Api.Models;

/// <summary>
/// A stock item in the store / warehouse.
/// </summary>
public class Item
{
    public int Id { get; set; }

    [MaxLength(TextLimits.Name)]
    public string Name { get; set; } = string.Empty;

    // A unique product code / SKU.
    [MaxLength(TextLimits.Code)]
    public string Code { get; set; } = string.Empty;

    public int Quantity { get; set; }

    // Unit of measure, e.g. "pcs", "box", "kg".
    [MaxLength(TextLimits.Short)]
    public string Unit { get; set; } = "pcs";

    [BuyingPrice] // hidden from people who may not see prices (Json/MoneyVisibility.cs)
    public decimal Price { get; set; }

    // The item's photo on disk (see FileStorage), or null. Internal: the API
    // never sends it — it sends PhotoUrl instead.
    [JsonIgnore]
    [MaxLength(TextLimits.Short)]
    public string? PhotoName { get; set; }

    // Where the photo is served (GET /api/items/{id}/photo), or null. The file's
    // own name is in the link, so a new photo gets a new link and a browser never
    // keeps showing the old one.
    [NotMapped]
    public string? PhotoUrl => PhotoName is null ? null : $"/api/items/{Id}/photo?v={Path.GetFileNameWithoutExtension(PhotoName)}";

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
