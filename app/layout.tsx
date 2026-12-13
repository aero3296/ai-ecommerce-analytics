import "./globals.css";
import "./fulfillment.css";
import "./monitor.css";
import "./trend.css";
import "./mix.css";
import "./workspace.css";
export const metadata = {
  title: "AI 电商运营分析平台",
  description: "用订单数据分析电商经营趋势、品类结构和商品表现。",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
