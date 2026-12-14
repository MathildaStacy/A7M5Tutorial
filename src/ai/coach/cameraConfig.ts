import {byId} from '../../camera/controls';

// The app does not read the physical camera's custom assignments.
export const factoryCameraConfig = {
  source: '仅供参考的出厂设置，未读取用户真机或自定义配置。',
  defaults: {
    C1: byId.btn_c1.default_function,
    C2: byId.btn_c2.default_function,
    C3: byId.btn_c3.default_function,
    C4: byId.btn_c4.default_function,
    AEL: byId.btn_ael.default_function,
    'AF-ON': byId.btn_afon.default_function,
    对焦保持按钮: byId.btn_focus_hold.default_function,
  },
};
