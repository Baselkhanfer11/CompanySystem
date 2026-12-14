using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CompanySystem.Api.Auth;

namespace CompanySystem.Api.Tests;

/// <summary>
/// Item photos: only real pictures are taken, anyone signed in can see them,
/// only buyers and managers can change them, and a new photo gets a new link.
/// </summary>
public class ItemPhotoTests(ApiFactory api) : IClassFixture<ApiFactory>
{
    // How a PNG and a JPEG start; the API checks the bytes, not the name.
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 5, 6, 7, 8];

    [Fact]
    public async Task A_photo_is_uploaded_shown_replaced_and_removed()
    {
        var admin = await api.SignInAsAdmin();
        var item = await NewItem(admin);

        var first = await admin.PostAsync($"/api/items/{item}/photo", Form(Png, "photo.png"));
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var firstUrl = (await first.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("photoUrl").GetString();
        Assert.StartsWith($"/api/items/{item}/photo?v=", firstUrl);

        // Anyone signed in sees it, as the real type, cached for good.
        var employee = await api.CreatePerson(Roles.Employee, "Photo viewer");
        var shown = await employee.Client.GetAsync(firstUrl);
        Assert.Equal(HttpStatusCode.OK, shown.StatusCode);
        Assert.Equal("image/png", shown.Content.Headers.ContentType?.MediaType);
        Assert.Equal(Png, await shown.Content.ReadAsByteArrayAsync());
        Assert.Contains("immutable", shown.Headers.CacheControl?.ToString());

        // Replacing it gives a new link (so no browser keeps the old picture).
        var second = await admin.PostAsync($"/api/items/{item}/photo", Form(Jpeg, "photo.jpg"));
        var secondUrl = (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("photoUrl").GetString();
        Assert.NotEqual(firstUrl, secondUrl);
        Assert.Equal("image/jpeg", (await admin.GetAsync(secondUrl)).Content.Headers.ContentType?.MediaType);

        // The list carries the link; the file's own name never leaves the API.
        var listed = (await admin.GetFromJsonAsync<JsonElement>("/api/items")).EnumerateArray().Single(i => i.GetProperty("id").GetInt32() == item);
        Assert.Equal(secondUrl, listed.GetProperty("photoUrl").GetString());
        Assert.False(listed.TryGetProperty("photoName", out _));

        // Removing it.
        Assert.Equal(HttpStatusCode.NoContent, (await admin.DeleteAsync($"/api/items/{item}/photo")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"/api/items/{item}/photo")).StatusCode);
        var after = await admin.GetFromJsonAsync<JsonElement>($"/api/items/{item}");
        Assert.Equal(JsonValueKind.Null, after.GetProperty("photoUrl").ValueKind);
    }

    [Fact]
    public async Task Only_real_pictures_are_taken_whatever_the_name_or_claimed_type()
    {
        var admin = await api.SignInAsAdmin();
        var item = await NewItem(admin);

        var fake = Form("<html>not a picture</html>"u8.ToArray(), "photo.png", "image/png");
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync($"/api/items/{item}/photo", fake)).StatusCode);

        var tooBig = new byte[2 * 1024 * 1024 + 1];
        Png.CopyTo(tooBig, 0);
        var res = await admin.PostAsync($"/api/items/{item}/photo", Form(tooBig, "big.png"));
        Assert.True(res.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.RequestEntityTooLarge);
    }

    [Fact]
    public async Task Only_buyers_and_managers_change_photos()
    {
        var admin = await api.SignInAsAdmin();
        var item = await NewItem(admin);
        var employee = await api.CreatePerson(Roles.Employee, "Photo employee");
        var buyer = await api.CreatePerson(Roles.ProcurementOfficer, "Photo buyer");

        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Client.PostAsync($"/api/items/{item}/photo", Form(Png, "p.png"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await buyer.Client.PostAsync($"/api/items/{item}/photo", Form(Png, "p.png"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await employee.Client.DeleteAsync($"/api/items/{item}/photo")).StatusCode);
    }

    private static async Task<int> NewItem(HttpClient client)
    {
        var res = await client.PostAsJsonAsync("/api/items", new { name = "Item", code = $"P-{Guid.NewGuid():N}"[..12], quantity = 1, unit = "pcs", price = 1m });
        return (await res.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<ApiFactory.IdBody>())!.Id;
    }

    private static MultipartFormDataContent Form(byte[] bytes, string fileName, string? claimedType = null)
    {
        var file = new ByteArrayContent(bytes);
        if (claimedType is not null) file.Headers.ContentType = new MediaTypeHeaderValue(claimedType);
        return new MultipartFormDataContent { { file, "photo", fileName } };
    }
}
