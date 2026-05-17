#!/usr/bin/env python3
"""
DMG 分析器包装器 - 为 Node.js 应用提供 JSON 输出接口
"""

import sys
import json
import os
import subprocess
from pathlib import Path

def analyze_dmg(dmg_path):
    """
    分析 DMG 文件并返回 JSON 结果
    """
    try:
        # 确保 dmg_analyzer 模块可用
        sys.path.insert(0, str(Path(__file__).parent.parent.parent / 'refuse-ctf--continue'))
        
        from dmg_analyzer.mount import mount_dmg
        from dmg_analyzer.scanner import scan_mounted
        from dmg_analyzer.reporter import generate_report
        
        # 挂载 DMG
        mount_result = mount_dmg(dmg_path)
        if not mount_result.success:
            return {
                "success": False,
                "error": f"Failed to mount DMG: {mount_result.error}",
                "mount_point": None
            }
        
        # 扫描挂载点
        scan_result = scan_mounted(mount_result.mount_point)
        
        # 生成报告
        report = generate_report(
            dmg_path=dmg_path,
            mount_point=mount_result.mount_point,
            scan_result=scan_result
        )
        
        # 卸载 DMG
        try:
            subprocess.run(['hdiutil', 'detach', mount_result.mount_point], 
                         capture_output=True, text=True)
        except Exception as e:
            print(f"Warning: Failed to unmount {mount_result.mount_point}: {e}", file=sys.stderr)
        
        return {
            "success": True,
            "dmg_info": {
                "path": dmg_path,
                "size": os.path.getsize(dmg_path) if os.path.exists(dmg_path) else 0
            },
            "mount_info": {
                "mount_point": mount_result.mount_point,
                "success": mount_result.success
            },
            "scan_info": {
                "total_files": len(scan_result.files) if hasattr(scan_result, 'files') else 0,
                "binary_files": len([f for f in scan_result.files if f.file_type == 'binary']) 
                               if hasattr(scan_result, 'files') else 0,
                "config_files": len([f for f in scan_result.files if f.file_type == 'config']) 
                              if hasattr(scan_result, 'files') else 0
            },
            "report": report.__dict__ if hasattr(report, '__dict__') else str(report)
        }
        
    except ImportError as e:
        return {
            "success": False,
            "error": f"Failed to import dmg_analyzer modules: {e}",
            "python_path": sys.path
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Analysis failed: {str(e)}",
            "exception_type": type(e).__name__
        }

def main():
    """命令行入口"""
    if len(sys.argv) < 2:
        print(json.dumps({
            "success": False,
            "error": "Usage: python analyzer.py <dmg_file_path>"
        }, indent=2))
        sys.exit(1)
    
    dmg_path = sys.argv[1]
    
    if not os.path.exists(dmg_path):
        print(json.dumps({
            "success": False,
            "error": f"DMG file not found: {dmg_path}"
        }, indent=2))
        sys.exit(1)
    
    result = analyze_dmg(dmg_path)
    print(json.dumps(result, indent=2))
    
    # 根据成功状态设置退出码
    sys.exit(0 if result.get("success", False) else 1)

if __name__ == "__main__":
    main()
