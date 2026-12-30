import { Brand } from "@/components/brand";
import { ThemeSwitch } from "@/components/theme";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="auth"><div><Brand /><ThemeSwitch /></div><main>{children}</main></div>;
}
