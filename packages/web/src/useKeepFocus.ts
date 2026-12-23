import { useEffect, useRef } from 'react';

// 초점이 있던 버튼이 사라지거나 잠기면 초점을 container로 옮긴다
export const useKeepFocus = () => {
  const container = useRef<HTMLElement>(null);
  const hadFocus = useRef(false);

  useEffect(() => {
    // 닫힌 대화상자가 연 버튼으로 초점을 되돌린 뒤에 본다
    const timer = setTimeout(() => {
      const { activeElement } = document;
      const isLost =
        activeElement === document.body ||
        (activeElement?.matches(':disabled') && container.current?.contains(activeElement));
      if (!hadFocus.current || !isLost || document.querySelector('[role=dialog]')) return;
      container.current?.focus();
    });
    return () => clearTimeout(timer);
  });

  return {
    container,
    onFocus: () => {
      hadFocus.current = true;
    },
    // 요소가 사라질 때는 React가 blur를 부르지 않아, 사용자가 옮긴 것만 여기로 온다
    onBlur: () => {
      hadFocus.current = false;
    },
  };
};
