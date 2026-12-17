#!/usr/bin/env python3
"""
Server lifecycle manager for Playwright tests.
Starts server(s), waits for them to be ready, runs test script, then cleans up.
"""

import argparse
import subprocess
import socket
import time
import sys
import signal
import os

def wait_for_port(port, timeout=30):
    """Wait for a port to become available."""
    start = time.time()
    while time.time() - start < timeout:
        try:
            with socket.create_connection(('localhost', port), timeout=1):
                return True
        except (ConnectionRefusedError, OSError):
            time.sleep(0.5)
    return False

def main():
    parser = argparse.ArgumentParser(
        description='Manage server lifecycle for Playwright tests'
    )
    parser.add_argument(
        '--server',
        action='append',
        required=True,
        help='Server command to run (can be specified multiple times)'
    )
    parser.add_argument(
        '--port',
        type=int,
        action='append',
        required=True,
        help='Port to wait for (can be specified multiple times, must match --server count)'
    )
    parser.add_argument(
        'test_script',
        help='Python test script to run after servers are ready'
    )
    parser.add_argument(
        '--timeout',
        type=int,
        default=30,
        help='Timeout in seconds to wait for servers (default: 30)'
    )
    
    args = parser.parse_args()
    
    if len(args.server) != len(args.port):
        print("Error: Number of --server and --port arguments must match")
        sys.exit(1)
    
    processes = []
    
    def cleanup(signum=None, frame=None):
        """Clean up all processes."""
        print("\nCleaning up...")
        for proc in processes:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        sys.exit(0 if signum is None else 1)
    
    signal.signal(signal.SIGINT, cleanup)
    signal.signal(signal.SIGTERM, cleanup)
    
    # Start all servers
    for i, (server_cmd, port) in enumerate(zip(args.server, args.port)):
        print(f"Starting server {i+1}: {server_cmd} (port {port})")
        proc = subprocess.Popen(
            server_cmd,
            shell=True,
            preexec_fn=os.setsid,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )
        processes.append(proc)
        
        # Wait for port
        if not wait_for_port(port, args.timeout):
            print(f"Error: Server on port {port} did not start within {args.timeout}s")
            cleanup()
        print(f"✓ Server {i+1} ready on port {port}")
    
    # Run test script
    print(f"\nRunning test: {args.test_script}")
    test_result = subprocess.run(['python3', args.test_script])
    
    # Cleanup
    cleanup()
    
    sys.exit(test_result.returncode)

if __name__ == '__main__':
    main()
