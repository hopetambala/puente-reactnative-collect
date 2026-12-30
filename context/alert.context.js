import React, { createContext, useMemo, useState } from "react";
import { Keyboard } from "react-native";

export const AlertContext = createContext();

export function AlertContextProvider({ children }) {
  const [visible, setVisible] = useState(false);
  // `id` changes with every alert, so repeating a message that is still up shows
  // it again for its full time instead of looking like nothing happened.
  const [current, setCurrent] = useState({ id: 0, tone: "success" });

  const alert = (message, { tone = "success" } = {}) => {
    // The message sits at the bottom of the screen, behind an open keyboard.
    Keyboard.dismiss();
    setCurrent(({ id }) => ({ id: id + 1, message, tone }));
    setVisible(true);
  };

  const dismiss = () => {
    setVisible(false);
  };

  const contextValue = useMemo(
    () => ({ ...current, visible, alert, dismiss }),
    [current, visible]
  );

  return (
    <AlertContext.Provider value={contextValue}>
      {children}
    </AlertContext.Provider>
  );
}
