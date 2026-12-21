using System.Net;
using System.Net.Mail;

namespace MeetingManager.Core;

public sealed class SmtpSettings
{
    public bool Enabled { get; set; }
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public bool UseSsl { get; set; } = true;
    public string Username { get; set; } = "";
    public string Password { get; set; } = "";
    public string FromEmail { get; set; } = "";
    public string FromName { get; set; } = "Meeting Manager";
}

public static class EmailService
{
    public static SmtpSettings Config { get; private set; } = new();

    public static void Configure(IConfiguration configuration)
    {
        var s = new SmtpSettings();
        configuration.GetSection("Smtp").Bind(s);
        Config = s;
    }

    public static async Task<(bool Ok, string Message)> SendAsync(string toEmail, string subject, string htmlBody)
    {
        if (!Config.Enabled)
            return (false, "ارسال ایمیل در appsettings.json غیرفعال است (Smtp.Enabled = false).");
        if (string.IsNullOrWhiteSpace(toEmail))
            return (false, "آدرس ایمیل گیرنده خالی است.");
        if (string.IsNullOrWhiteSpace(Config.Host) || string.IsNullOrWhiteSpace(Config.FromEmail))
            return (false, "تنظیمات Host یا FromEmail سرور ایمیل سازمانی کامل نیست.");

        try
        {
            using var msg = new MailMessage
            {
                From = new MailAddress(Config.FromEmail, Config.FromName),
                Subject = subject,
                Body = WrapRtlTemplate(subject, htmlBody),
                IsBodyHtml = true
            };
            msg.To.Add(toEmail.Trim());

            using var client = new SmtpClient(Config.Host, Config.Port)
            {
                EnableSsl = Config.UseSsl,
                DeliveryMethod = SmtpDeliveryMethod.Network,
                Timeout = 15000
            };

            if (!string.IsNullOrWhiteSpace(Config.Username))
            {
                client.UseDefaultCredentials = false;
                client.Credentials = new NetworkCredential(Config.Username, Config.Password);
            }

            await client.SendMailAsync(msg);
            return (true, "ایمیل با موفقیت ارسال شد.");
        }
        catch (Exception ex)
        {
            return (false, $"خطا در ارسال ایمیل: {ex.Message}");
        }
    }

    private static string WrapRtlTemplate(string title, string bodyHtml) => $@"
<!doctype html>
<html lang=""fa"" dir=""rtl"">
<body style=""margin:0;padding:20px;background:#f4f6fb;font-family:Tahoma,Segoe UI,Arial,sans-serif;direction:rtl;text-align:right;color:#1e293b;"">
  <div style=""max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;"">
    <div style=""background:#1e3a8a;color:#ffffff;padding:16px 20px;font-size:16px;font-weight:bold;"">
      {System.Net.WebUtility.HtmlEncode(title)}
    </div>
    <div style=""padding:20px;line-height:1.9;font-size:14px;"">
      {bodyHtml}
    </div>
    <div style=""padding:12px 20px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;"">
      این پیام به‌صورت خودکار از سامانه مدیریت جلسات ارسال شده است.
    </div>
  </div>
</body>
</html>";
}