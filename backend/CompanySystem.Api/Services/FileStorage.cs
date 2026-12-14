namespace CompanySystem.Api.Services;

/// <summary>
/// Saves uploaded files to a local folder on disk (Storage/uploads under the
/// app's content root) and reads them back. One company on one server doesn't
/// need cloud storage; if that ever changes, only this class is swapped out.
/// </summary>
public class FileStorage
{
    private readonly string _root;

    public FileStorage(IWebHostEnvironment env)
    {
        _root = Path.Combine(env.ContentRootPath, "Storage", "uploads");
    }

    /// <summary>Saves the uploaded file under a new unique name and returns that name.</summary>
    public async Task<string> SaveAsync(IFormFile file)
    {
        Directory.CreateDirectory(_root);
        var storedName = $"{Guid.NewGuid():N}{Path.GetExtension(file.FileName)}";
        var fullPath = Path.Combine(_root, storedName);

        await using var stream = File.Create(fullPath);
        await file.CopyToAsync(stream);

        return storedName;
    }

    /// <summary>
    /// Saves already-read content under a new unique name in a sub-folder, with the
    /// extension given (not one taken from what the user called the file), and
    /// returns that stored name, e.g. "item-photos/3f2a….jpg".
    /// </summary>
    public async Task<string> SaveAsync(byte[] content, string folder, string extension)
    {
        Directory.CreateDirectory(Path.Combine(_root, folder));
        var storedName = $"{folder}/{Guid.NewGuid():N}{extension}";
        await File.WriteAllBytesAsync(PathFor(storedName), content);
        return storedName;
    }

    /// <summary>The absolute path of a stored file.</summary>
    public string PathFor(string storedName) => Path.Combine(_root, storedName);

    /// <summary>Opens a stored file for reading, or null if it's missing.</summary>
    public Stream? OpenRead(string storedName)
    {
        var fullPath = PathFor(storedName);
        return File.Exists(fullPath) ? File.OpenRead(fullPath) : null;
    }

    /// <summary>Deletes a stored file if it exists (used when a document is removed).</summary>
    public void Delete(string storedName)
    {
        var fullPath = PathFor(storedName);
        if (File.Exists(fullPath)) File.Delete(fullPath);
    }
}
