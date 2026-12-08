import "./fonts.css";
import "./globals.css";

export const metadata = {
  title: "ClewQuest",
  description: "PSLE practice for Primary school students: English and Chinese.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
