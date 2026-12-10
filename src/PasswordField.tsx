import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

export function PasswordField(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  const action = visible ? "Hide password" : "Show password";
  return (
    <span className="password-control">
      <input {...props} type={visible ? "text" : "password"} />
      <button type="button" aria-label={action} title={action} aria-pressed={visible}
        onClick={() => setVisible(current => !current)}>
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </span>
  );
}
