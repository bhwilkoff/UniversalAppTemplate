using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Styling;
using Avalonia.Threading;
using Avalonia.VisualTree;
using AppName.App.ViewModels;
using AppName.App.Views;

namespace AppName.HeadlessTests;

/// Draws the whole shell at a generous width and at the narrow floor, in both themes, and
/// measures what was drawn. Each drawing is also saved as a PNG, so a session can look at the
/// Windows app from a Mac. The picture is a tool; the measurement is the test (docs/TESTING.md).
public class ShellSnapshots
{
    private static string ArtifactDir()
    {
        var d = Environment.GetEnvironmentVariable("APPNAME_ARTIFACTS")
                ?? Path.Combine(AppContext.BaseDirectory, "artifacts");
        Directory.CreateDirectory(d);
        return d;
    }

    // MEASURES (design): on a small laptop no words run off the side of the window or get cut short
    // IF RED (2): hold the merge and fix the layout at the narrow width
    // SEEN RED: windows/AppName.App/Views/SectionView.axaml: `MaxWidth="760"` -> `MinWidth="980"`
    // EXPECTS: docs/windows/WINDOWS-PLAYBOOK.md "Render the WHOLE shell at a NARROW width"
    [AvaloniaTheory]
    [InlineData(1180, 760, "Light")]
    [InlineData(1180, 760, "Dark")]
    [InlineData(900, 680, "Light")]   // the narrow floor (MinWidth/MinHeight)
    [InlineData(900, 680, "Dark")]
    public void No_words_are_cut_off(int w, int h, string theme)
    {
        var win = new MainWindow
        {
            DataContext = new MainWindowViewModel(),
            Width = w,
            Height = h,
            RequestedThemeVariant = theme == "Dark" ? ThemeVariant.Dark : ThemeVariant.Light,
        };
        win.Show();
        Dispatcher.UIThread.RunJobs();
        win.CaptureRenderedFrame()!.Save(Path.Combine(ArtifactDir(), $"shell-{w}x{h}-{theme}.png"));

        var words = win.GetVisualDescendants().OfType<TextBlock>()
            .Where(t => t.IsEffectivelyVisible && !string.IsNullOrWhiteSpace(t.Text)).ToList();
        Assert.True(words.Count >= 3, $"only {words.Count} pieces of text were drawn");

        var cut = words.Where(t =>
        {
            var left = t.TranslatePoint(new Point(0, 0), win)!.Value.X;
            return left < 0 || left + t.Bounds.Width > w + 1 || t.TextLayout.Width > t.Bounds.Width + 1;
        }).Select(t => t.Text);
        Assert.Empty(cut);
    }
}
