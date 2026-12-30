import { Brand } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="auth"><div><Brand /></div><main>{children}</main></div>;
}
